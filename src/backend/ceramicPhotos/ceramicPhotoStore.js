/**
 * ceramicPhotos/ceramicPhotoStore.js — writes for the ceramics photo page
 * (token) and the order dashboard (logged-in staff). Patches only
 * WorkshopOrders.ceramicPhotos + actionLog. Never touches selectedProducts
 * or pickupItems.
 */
import { getItemWithRetry } from 'backend/wixDataRetry.js';
import { mergePatchWorkshopOrder } from 'backend/workshopOrderPatch.js';
import { uploadBase64ImageToWixMedia } from 'backend/studioUpsell/mediaUpload.js';
import { isCeramicsOrder, loadOrdersByToken, listOrderPieces } from 'backend/ceramicPhotos/ceramicPhotoSession.js';

const UPLOAD_FOLDER = '/studio-happy/ceramic-photos';

function currentPhotos(order) {
    return Array.isArray(order?.ceramicPhotos) ? order.ceramicPhotos : [];
}

function withLog(order, actor, action) {
    const now = new Date().toISOString();
    const actionLog = [
        { timestamp: now, user: actor || 'מערכת', action },
        ...(Array.isArray(order.actionLog) ? order.actionLog : []),
    ].slice(0, 200);
    return { now, actionLog };
}

function piecesResult(orderId, order, ceramicPhotos) {
    return { orderId, pieces: listOrderPieces({ ...order, ceramicPhotos }) };
}

async function requireOrder(orderId, token) {
    if (token) {
        const orders = await loadOrdersByToken(token);
        if (!orders.some((o) => o._id === orderId)) throw new Error('NOT_FOUND: ההזמנה אינה שייכת לסדנה זו.');
    }
    const order = await getItemWithRetry('WorkshopOrders', orderId, { callerLabel: 'ceramicPhotoStore.requireOrder' });
    if (!order) throw new Error('NOT_FOUND: ההזמנה לא נמצאה.');
    if (!token && !isCeramicsOrder(order)) throw new Error('BAD_REQUEST: ההזמנה אינה סדנת קרמיקה.');
    if (order.cancelledAt) throw new Error('ORDER_CANCELLED: ההזמנה מבוטלת.');
    return order;
}

/** token set → photo-page session. token omitted → dashboard (caller already authorized). */
export async function saveCeramicPhoto(orderId, key, base64, actor, token = null) {
    const order = await requireOrder(orderId, token);
    const piece = listOrderPieces(order).find((p) => p.key === key);
    if (!piece) throw new Error('BAD_REQUEST: כלי לא מוכר.');

    const safeKey = String(key).replace(/[^a-zA-Z0-9_-]/g, '-');
    const { fileUrl } = await uploadBase64ImageToWixMedia(base64, `ceramic-${orderId}-${safeKey}-${Date.now()}.jpg`, {
        folder: UPLOAD_FOLDER,
        source: 'ceramic-photo',
    });

    const photos = currentPhotos(order);
    const existing = photos.find((p) => p.key === key);
    const { now, actionLog } = withLog(
        order,
        actor,
        `${existing?.imageUrl ? 'הוחלפה' : 'הועלתה'} תמונת ${piece.label}`,
    );
    const ceramicPhotos = existing
        ? photos.map((p) => (p.key === key ? { ...p, imageUrl: fileUrl, uploadedAt: now } : p))
        : [...photos, { key, imageUrl: fileUrl, uploadedAt: now, extra: !!piece.extra }];

    await mergePatchWorkshopOrder(orderId, { ceramicPhotos, actionLog }, 'ceramicPhotoStore.saveCeramicPhoto');
    return piecesResult(orderId, order, ceramicPhotos);
}

export async function addExtraCeramicPiece(orderId, actor, token = null) {
    const order = await requireOrder(orderId, token);
    const photos = currentPhotos(order);
    const maxN = photos
        .filter((p) => p.extra)
        .reduce((max, p) => Math.max(max, Number(String(p.key).split(':')[2]) || 0), 0);
    const { now, actionLog } = withLog(order, actor, 'נוסף כלי קרמיקה נוסף להזמנה');
    const ceramicPhotos = [...photos, { key: `cup:extra:${maxN + 1}`, imageUrl: null, extra: true, addedAt: now }];

    await mergePatchWorkshopOrder(orderId, { ceramicPhotos, actionLog }, 'ceramicPhotoStore.addExtraCeramicPiece');
    return piecesResult(orderId, order, ceramicPhotos);
}

/** Regular piece: clears the photo. Extra piece: deletes it (unless already in a pickup flow). */
export async function removeCeramicPhoto(orderId, key, actor, token = null) {
    const order = await requireOrder(orderId, token);
    const photos = currentPhotos(order);
    const target = photos.find((p) => p.key === key);
    if (!target) return piecesResult(orderId, order, photos);

    const label = listOrderPieces(order).find((p) => p.key === key)?.label || 'כלי קרמיקה';
    let ceramicPhotos;
    let action;
    if (target.extra) {
        const inPickup = (order.pickupItems || []).some((it) => it.key === key);
        if (inPickup) throw new Error('CONFLICT: הכלי כבר בתהליך איסוף ולא ניתן להסירו.');
        ceramicPhotos = photos.filter((p) => p.key !== key);
        action = `הוסר ${label} (כלי נוסף)`;
    } else if (!target.imageUrl) {
        return piecesResult(orderId, order, photos);
    } else {
        ceramicPhotos = photos.map((p) => (p.key === key ? { ...p, imageUrl: null, uploadedAt: null } : p));
        action = `הוסרה תמונת ${label}`;
    }

    const { actionLog } = withLog(order, actor, action);
    await mergePatchWorkshopOrder(orderId, { ceramicPhotos, actionLog }, 'ceramicPhotoStore.removeCeramicPhoto');
    return piecesResult(orderId, order, ceramicPhotos);
}
