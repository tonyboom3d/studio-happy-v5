/**
 * ceramicPhotos/ceramicPhotoSession.js — token session + piece model for the
 * "צילום כלי קרמיקה" staff page.
 *
 * One token is shared by every paid ceramics order of the same workshop
 * (stored on WorkshopOrders.ceramicPhotoToken); the token IS the auth.
 *
 * WorkshopOrders CMS fields (create manually):
 *   ceramicPhotoToken (Text), ceramicPhotoNotifiedAt (Date/Time),
 *   ceramicPhotos (Array): [{ key, imageUrl, uploadedAt, extra, addedAt }]
 *
 * Piece keys MUST match getPickupItemCatalog() in order-manager-dashboard.js:
 *   `cup:<productId|unknown>:<n>` (n counts per product), extras `cup:extra:<n>`.
 */
import wixData from 'wix-data';
import { randomBytes } from 'crypto';
import { WORKSHOP_SERVICE_IDS } from 'backend/workshopServiceIds.js';
import {
    getLoggedInMember,
    getCurrentRoleRecord,
    extractMemberName,
    extractMemberEmail,
} from 'backend/staffRoles.js';

const SAC = { suppressAuth: true, consistentRead: true };
const ISRAEL_TZ = 'Asia/Jerusalem';
const DEFAULT_WORKSHOP_DURATION_MS = 3 * 60 * 60 * 1000;
const TOKEN_TTL_AFTER_END_MS = 24 * 60 * 60 * 1000;
const TOKEN_RE = /^[a-f0-9]{48}$/;
const CERAMICS_SERVICE_IDS = new Set(WORKSHOP_SERVICE_IDS.ceramics);

export const CERAMIC_PHOTOS_PAGE_URL = 'https://www.studiohappy.art/ceramic-photos';
export const CERAMICS_WORKSHOP_LABEL = 'סדנת קרמיקה';

/** Logged-in member with an active Dashboard_Roles row. Throws NOT_LOGGED_IN / ACCESS_DENIED. */
export async function assertCeramicPhotoStaff() {
    const member = await getLoggedInMember();
    if (!member) throw new Error('NOT_LOGGED_IN: יש להתחבר כדי לצלם את הכלים.');
    const role = await getCurrentRoleRecord(member);
    if (!role || role.active === false) {
        throw new Error('ACCESS_DENIED: אין לחשבון הזה הרשאה במערכת העובדים.');
    }
    const name = role.displayName || extractMemberName(member, extractMemberEmail(member)) || 'עובד';
    return { member, role, name };
}

export function isCeramicsOrder(order) {
    if (order?.workshopType) return order.workshopType === 'ceramics';
    return !!order?.serviceId && CERAMICS_SERVICE_IDS.has(order.serviceId);
}

export function generateSessionToken() {
    return randomBytes(24).toString('hex');
}

export function buildPhotoLink(token) {
    return `${CERAMIC_PHOTOS_PAGE_URL}?token=${encodeURIComponent(token)}`;
}

/** wix:image://v1/<id>/... → CDN url (optionally resized). */
export function toCeramicPhotoUrl(fileUrl, width, height) {
    if (!fileUrl) return null;
    const raw = String(fileUrl).trim();
    if (raw.startsWith('http')) return raw;
    const match = raw.match(/wix:image:\/\/v1\/([^/#]+)/);
    if (!match?.[1]) return null;
    const id = match[1];
    return width && height
        ? `https://static.wixstatic.com/media/${id}/v1/fill/w_${width},h_${height},q_75/${id}`
        : `https://static.wixstatic.com/media/${id}`;
}

function parseArrayField(raw) {
    if (!raw) return [];
    if (Array.isArray(raw)) return raw;
    if (typeof raw === 'string') {
        try {
            const parsed = JSON.parse(raw);
            return Array.isArray(parsed) ? parsed : [];
        } catch {
            return [];
        }
    }
    return [];
}

/** Dashboard payload: only photo thumbnails + extra flag (no raw CMS urls). */
export function mapCeramicPhotosForDashboard(order) {
    return parseArrayField(order?.ceramicPhotos).map((p) => ({
        key: p.key,
        extra: !!p.extra,
        img: toCeramicPhotoUrl(p.imageUrl, 200, 200),
    }));
}

export function getOrderEndMs(order) {
    const start = order?.workshopStart ? new Date(order.workshopStart).getTime() : 0;
    const end = order?.workshopEnd ? new Date(order.workshopEnd).getTime() : 0;
    return end || (start ? start + DEFAULT_WORKSHOP_DURATION_MS : 0);
}

function formatTimeIL(dateInput) {
    if (!dateInput) return '';
    return new Intl.DateTimeFormat('he-IL', { timeZone: ISRAEL_TZ, hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(dateInput));
}

function formatDateIL(dateInput) {
    if (!dateInput) return '';
    return new Intl.DateTimeFormat('he-IL', { timeZone: ISRAEL_TZ, weekday: 'long', day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date(dateInput));
}

/** Same expansion as expandCupSelections/getPickupItemCatalog in the dashboard CE. */
export function listOrderPieces(order) {
    const selected = parseArrayField(order?.selectedProducts);
    const photos = parseArrayField(order?.ceramicPhotos);
    const photoByKey = new Map(photos.map((p) => [p.key, p]));

    const base = [];
    const seenByProduct = {};
    for (const sel of selected) {
        const qty = Math.max(1, Number(sel?.quantity) || 1);
        for (let i = 0; i < qty; i++) {
            const productKey = sel?.productId || 'unknown';
            const n = (seenByProduct[productKey] = (seenByProduct[productKey] || 0) + 1);
            base.push({ key: `cup:${productKey}:${n}`, refImage: sel?.imageUrl || toCeramicPhotoUrl(sel?.image, 200, 200) || null });
        }
    }
    if (!base.length) {
        const count = Math.max(0, Number(order?.rugCount) || 0);
        for (let n = 1; n <= count; n++) base.push({ key: `cup:unknown:${n}`, refImage: null });
    }

    const extras = photos.filter((p) => p.extra).map((p) => ({ key: p.key, refImage: null, extra: true }));
    return [...base, ...extras].map((piece, idx) => {
        const photo = photoByKey.get(piece.key);
        return {
            key: piece.key,
            label: `כלי קרמיקה ${idx + 1}`,
            extra: !!piece.extra,
            refImage: piece.refImage || null,
            photoUrl: toCeramicPhotoUrl(photo?.imageUrl, 600, 600),
        };
    });
}

/**
 * Resolves a token to its (paid, not cancelled) orders. Throws NOT_FOUND /
 * EXPIRED with Hebrew messages (same CODE:message convention as pickupService).
 */
export async function loadOrdersByToken(token) {
    if (!token || !TOKEN_RE.test(String(token))) throw new Error('NOT_FOUND: הקישור אינו תקף.');
    const result = await wixData.query('WorkshopOrders')
        .eq('ceramicPhotoToken', token)
        .limit(100)
        .find(SAC);
    const orders = (result.items || []).filter((o) => o.status === 'paid' && !o.cancelledAt);
    if (!orders.length) throw new Error('NOT_FOUND: הקישור אינו תקף.');

    const lastEnd = Math.max(...orders.map(getOrderEndMs));
    if (!lastEnd || Date.now() > lastEnd + TOKEN_TTL_AFTER_END_MS) {
        throw new Error('EXPIRED: הקישור פג תוקף.');
    }
    return orders;
}

export function buildSessionDto(orders) {
    const sorted = [...orders].sort((a, b) => String(a.organizerName || '').localeCompare(String(b.organizerName || ''), 'he'));
    const start = sorted.reduce((min, o) => Math.min(min, new Date(o.workshopStart).getTime()), Infinity);
    const end = Math.max(...sorted.map(getOrderEndMs));
    return {
        workshopName: CERAMICS_WORKSHOP_LABEL,
        dateLabel: formatDateIL(start),
        timeRange: `${formatTimeIL(start)} - ${formatTimeIL(end)}`,
        orders: sorted.map((o) => ({
            orderId: o._id,
            organizerName: o.organizerName || '',
            orderNumber: o.ecomOrderNumber || '',
            pieces: listOrderPieces(o),
        })),
    };
}
