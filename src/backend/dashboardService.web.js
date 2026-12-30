import { availabilityCalendar } from 'wix-bookings.v2';
import { extendedBookings } from '@wix/bookings';
import { orders as ecomOrders } from '@wix/ecom';
import { auth } from '@wix/essentials';
import wixData from 'wix-data';
import { Permissions, webMethod } from 'wix-web-module';
import { mediaManager } from 'wix-media-backend';
import { currentMember } from 'wix-members-backend';
import { sendOrderConfirmationManyChat, sendTuftingPromoCouponManyChat } from 'backend/manychatService.jsw';
import {
    getPromoCouponsByOrderIds,
    getPromoCouponForOrder,
    cancelPromoCouponsForOrder,
    markPromoCouponSent,
} from 'backend/promoCouponService.js';
import { sendTuftingPromoCouponEmail } from 'backend/promoEmailService.js';
import { SKETCH_STATUS, SKETCH_STATUSES, normalizeSketchStatus, isLockedStatus, isPreparedSketchStatus } from 'backend/sketchStatus.js';
import { PERMISSION_KEYS, PERMISSION_DEFAULTS, refId } from 'backend/staffRoles.js';
import { getItemWithRetry } from 'backend/wixDataRetry.js';
import { mergePatchWorkshopOrder } from 'backend/workshopOrderPatch.js';
import { TUFTING_SERVICE_IDS, getSketchUploadWindowState, isTuftingServiceId } from 'backend/sketchEditingPolicy.js';
import { toDateKey } from 'backend/availabilityRules.js';
import { canonicalSessionKey } from 'backend/schedulingEngine.js';
import { cancelRescheduleRequest as cancelRescheduleRequestCore } from 'backend/rescheduleService.web.js';
import {
    listPendingRescheduleRequests,
    approveReschedule,
    rejectReschedule,
} from 'backend/rescheduleDecision.js';
import {
    TEMPLATE_USE,
    assertTemplateUse,
    mapTemplateRow,
    resolveTemplateUse,
} from 'backend/whatsappTemplates.js';
import { reprintCheckinReceipts as reprintCheckinReceiptsCore } from 'backend/checkin/checkinReceipts.js';
import { uploadBase64ImageToWixMedia } from 'backend/studioUpsell/mediaUpload.js';
import { mapCeramicPhotosForDashboard } from 'backend/ceramicPhotos/ceramicPhotoSession.js';
import { paidAmountOf } from 'backend/orderUtils.js';
import { loadEventTagsByOrderId } from 'backend/calendarOrderEvents.js';
import {
    quoteAttachKind,
    loadQuoteWorkshopOrders,
    sketchLinkFor,
    sendQuoteSketchLink,
    isQuoteOrderId,
    quoteIdFromOrderId,
    QUOTE_RUG_SIZES,
    quoteRugSize,
    syncQuoteRugSize,
} from 'backend/quoteSketches.js';
import { writeQuoteLog } from 'backend/quoteLog.js';
import { venueModeOf } from 'backend/quoteVenue.js';
import { loadAddonsCatalog } from 'backend/quoteCore.js';
import { effectiveDuties, dutiesEmoji, staffEmoji, namedDuties } from 'public/custom-elements/quote-duties/staffDuties.js';

const SA = { suppressAuth: true };
const ORDER_DEBUG_USER_ID = 'e5af95ac-27b1-45e9-9de4-bd89adffc953';

// Labels for order-template rows whose `actionKey` holds a ManyChat
// notification_type value (see manychatService.jsw) — shown in the dashboard's
// "send WhatsApp" preview list instead of the raw machine key.
const ORDER_NOTIFICATION_TYPE_LABELS = {
    order_confirmed: 'אישור הזמנה (אוטומטי בתשלום)',
    sketch_selected: 'בחירת סקיצה (אוטומטי)',
    admin_otp_new1: 'קוד אימות ניהול הזמנה (אוטומטי)',
    order_dashboard_message: 'הודעת סטטוס הזמנה (נשלחת מכפתור זה)',
};

function isOrderDebugUser(member) {
    return !!member?._id && member._id === ORDER_DEBUG_USER_ID;
}
const ISRAEL_TZ = 'Asia/Jerusalem';
const elevatedGetEcomOrder = auth.elevate(ecomOrders.getOrder);
const elevatedQueryExtendedBookings = auth.elevate(extendedBookings.queryExtendedBookings);

// Must stay in sync with TUFTING_SERVICE_IDS in bookingService.web.js — used only
// as a fallback when the `workshops` CMS collection has no serviceIds mapped yet.
const FALLBACK_SERVICE_IDS = [
    '3406e74d-949b-44b0-a5cc-064548129c08',
    '22e86498-525e-4580-9c83-a4470b0c874d',
    'c1c1e799-84a9-4847-adf6-2a34480c5bfe',
];

// Keep in sync with CANDLES_SERVICE_IDS in bookingService.web.js
const CANDLES_SERVICE_ID_SET = new Set([
    'eb8fec0e-5d04-48a3-a795-e3e8051d07da',
    'f0f6e447-02d8-4808-80ba-3c380ce9eae8',
    '925f55fc-521d-43e7-a679-53d243e65268',
    'fd10d533-734f-4ef8-a69b-c8dad0dbf23d',
]);

function isCandlesOrder(order) {
    if (order?.workshopType) return order.workshopType === 'candles';
    return !!order?.serviceId && CANDLES_SERVICE_ID_SET.has(order.serviceId);
}

// Keep in sync with CERAMICS_SERVICE_IDS in bookingService.web.js
const CERAMICS_SERVICE_ID_SET = new Set([
    'ad89914a-1845-48c6-804d-544cd17f179b',
    'e32fde41-610e-40b1-97d4-9debbe11f35e',
    '3a17b10a-0862-4b22-9480-2b5d7b0582cd',
    '06508cd0-92ec-49d9-bd27-a3d4999afc89',
]);

function isCeramicsOrder(order) {
    if (order?.workshopType) return order.workshopType === 'ceramics';
    return !!order?.serviceId && CERAMICS_SERVICE_ID_SET.has(order.serviceId);
}

/** "טאפטینג + קרמיקה במתנה" promo — shape sent to the dashboard for a tufting order's coupon (if any). */
function mapPromoCouponForDashboard(row) {
    if (!row) return null;
    return {
        id: row._id,
        code: row.code,
        status: row.status,
        giftPieces: row.giftPieces || 0,
        discountAmountNis: row.discountAmountNis || (row.giftPieces || 0) * 170,
        redeemFrom: row.redeemFrom || null,
        expiresAt: row.expiresAt || null,
        redeemedAt: row.redeemedAt || null,
        lastSentAt: row.lastSentAt || null,
    };
}

function issuedPromoCouponCode(row) {
    const mapped = mapPromoCouponForDashboard(row);
    if (!mapped || mapped.status !== 'issued' || !mapped.code) return null;
    return String(mapped.code);
}
function convertWixImageUrl(wixUrl, width = 400, height = 400, quality = 80, mode = 'fill') {
    if (!wixUrl) return null;
    const raw = String(wixUrl).trim();
    if (!raw) return null;
    if (raw.startsWith('data:')) return raw;

    const resize = mode === 'fit' ? 'fit' : 'fill';
    const mediaId = raw.match(/wix:image:\/\/v1\/([^/#?]+)/)?.[1]
        || (mode === 'fit' ? raw.match(/static\.wixstatic\.com\/media\/([^/?#]+)/i)?.[1] : null);

    if (mediaId && (mode === 'fit' || raw.startsWith('wix:'))) {
        return `https://static.wixstatic.com/media/${mediaId}/v1/${resize}/w_${width},h_${height},q_${quality}/${mediaId}`;
    }
    if (raw.startsWith('http')) return raw;
    return null;
}

function parseProductSnapshot(raw) {
    if (!raw) return null;
    if (typeof raw === 'string') {
        try { return JSON.parse(raw); } catch { return null; }
    }
    return raw;
}

const DEFAULT_TYPE_COLOR_HEX = '#6B7280'; // Tailwind gray-500 — fallback when colorTag is missing/invalid.
const HEX_COLOR_RE = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;

// `workshops.colorTag` is now a HEX color field (e.g. "#4F46E5"); the custom
// element applies it as an inline style rather than a Tailwind class.
function normalizeColorHex(colorTag) {
    const value = (colorTag || '').trim();
    return HEX_COLOR_RE.test(value) ? value : DEFAULT_TYPE_COLOR_HEX;
}

function formatDateIL(dateObj) {
    if (!dateObj) return '';
    const d = new Date(dateObj);
    return new Intl.DateTimeFormat('en-GB', { timeZone: ISRAEL_TZ, day: '2-digit', month: '2-digit', year: 'numeric' }).format(d);
}

function formatTimeIL(dateObj) {
    if (!dateObj) return '';
    const d = new Date(dateObj);
    return new Intl.DateTimeFormat('en-GB', { timeZone: ISRAEL_TZ, hour: '2-digit', minute: '2-digit', hour12: false }).format(d);
}

const QUOTE_PAY_LABELS = { unpaid: 'לא שולם', deposit_paid: 'שולמה מקדמה', paid_full: 'שולם במלואו', awaiting_transfer_approval: 'אסמכתא לאישור' };
const QUOTE_SIG_LABELS = { pending: 'ממתין לחתימה', signed: 'נחתם' };

function ensureQuoteWorkshopTypes(typesMap) {
    typesMap['quote-birthday'] = { id: 'quote-birthday', title: 'יום הולדת', colorHex: '#DB2777', requiresSketch: false, serviceIds: [] };
    typesMap['quote-event'] = { id: 'quote-event', title: 'אירוע פרטי', colorHex: '#7C3AED', requiresSketch: false, serviceIds: [] };
    // Tufting quotes track sketches like a regular tufting workshop; the type filter folds them back into their base type (filterAs).
    typesMap['quote-birthday-tufting'] = { ...typesMap['quote-birthday'], id: 'quote-birthday-tufting', requiresSketch: true, filterAs: 'quote-birthday' };
    typesMap['quote-event-tufting'] = { ...typesMap['quote-event'], id: 'quote-event-tufting', requiresSketch: true, filterAs: 'quote-event' };
}

/** Shadow WorkshopOrders row + its SketchSelections for each tufting/ceramics quote: { [quoteId]: { order, sketches } }. */
async function loadQuoteAttachments(quotes) {
    try {
        const shadows = await loadQuoteWorkshopOrders(quotes);
        const orderIds = Object.values(shadows).map((o) => o._id);
        if (!orderIds.length) return {};
        const sketchesByOrderId = await loadSketchesForOrders(orderIds);
        const imagesById = await loadProductWixImagesById(Object.values(sketchesByOrderId).flat().map((sel) => sel.productId));
        const out = {};
        for (const [quoteId, order] of Object.entries(shadows)) {
            const sketches = sortSketchesByRugIndex((sketchesByOrderId[order._id] || []).map((sel) => mapSketch(sel, [], order, imagesById)));
            out[quoteId] = { order, sketches };
        }
        return out;
    } catch (err) {
        console.error('[dashboardService] loadQuoteAttachments failed:', err?.message || err);
        return {};
    }
}

function quoteLocalInstant(quote, hhmm) {
    if (!quote?.eventDate) return null;
    const base = startOfIsraelDay(new Date(quote.eventDate));
    const m = /^(\d{1,2}):(\d{2})$/.exec(String(hhmm || ''));
    if (!m) return base;
    return new Date(base.getTime() + ((Number(m[1]) * 60 + Number(m[2])) * 60000));
}

function quotePhoneDisp(phone) {
    const d = String(phone || '').replace(/\D/g, '');
    return d.startsWith('972') ? `0${d.slice(3)}` : (phone || '');
}

/** A quote blocks the calendar only after it is paid (or marked paid). Those become their own dashboard row. */
function mapCalendarQuote(quote, staffNames, attach = null, catalog = []) {
    const duties = effectiveDuties(quote.extras, quote.assignedStaffIds, quote.staffDuties, catalog);
    const addonEmoji = Object.fromEntries(duties.map((d) => [d.id, d.emoji]));
    const start = quoteLocalInstant(quote, quote.eventStartTime);
    const end = quoteLocalInstant(quote, quote.eventEndTime);
    const id = `quote-${quote._id}`;
    const birthday = quote.eventType === 'birthday';
    const kids = Number(quote.participants) || 0;
    const adults = Number(quote.adults) || 0;
    const kind = attach?.order ? quoteAttachKind(quote) : null;
    const tufting = kind === 'tufting';
    const ceramics = kind === 'ceramics';
    const sketches = tufting ? attach.sketches : [];
    const rugCount = kind ? (Number(attach.order.rugCount) || 0) : 0;
    const sketchesNeeded = tufting ? Math.max(sketches.length, rugCount) : 0;
    const sketchesSelected = sketches.filter((s) => !!s.img).length;
    const sketchesReady = sketches.filter((s) => isPreparedSketchStatus(s.status)).length;
    const hoursToStart = start ? hoursUntil(start) : null;
    const inAlertWindow = tufting && hoursToStart !== null && hoursToStart >= 0 && hoursToStart <= 6 * 24;
    const hasAlert = inAlertWindow && sketchesSelected < sketchesNeeded;
    const hasNotReadyAlert = inAlertWindow && sketchesReady < sketchesNeeded;
    const baseType = birthday ? 'quote-birthday' : 'quote-event';
    return {
        staffIds: quote.assignedStaffIds || [],
        workshop: {
            id,
            type: tufting ? `${baseType}-tufting` : baseType,
            title: quote.requestedWorkshop || (birthday ? 'יום הולדת' : 'אירוע פרטי'),
            date: formatDateIL(start || quote.eventDate),
            time: quote.eventStartTime || '',
            endTime: quote.eventEndTime || '',
            startTimestamp: start ? start.getTime() : null,
            endTimestamp: end ? end.getTime() : null,
            maxCapacity: Math.max(kids + adults, 1),
            currentCapacity: kids + adults,
            cmsCapacity: kids,
            groupsCount: 1,
            allGroupsCount: 1,
            waitlist: 0,
            instructors: (quote.assignedStaffIds || []).map((i) => staffNames[i]).filter(Boolean),
            emoji: dutiesEmoji(duties),
            instructorEmoji: Object.fromEntries((quote.assignedStaffIds || []).map((i) => [staffNames[i], staffEmoji(duties, i)])),
            totalSketchesNeeded: sketchesNeeded, sketchesSelected, sketchesReady, checkedInCount: 0,
            hasAlert, hasNotReadyAlert, isUrgent: (hasAlert || hasNotReadyAlert) && hoursToStart <= 48, unlinkedAddOns: [], isQuote: true,
            outsideStudio: venueModeOf(quote) === 'outside',
        },
        order: {
            id, workshopId: id, isQuoteOrder: true, workshopType: kind || 'quote',
            ...mapOrderSource({ isQuoteOrder: true }),
            organizerName: quote.customerName || '',
            organizerEmail: quote.customerEmail || '',
            organizerPhone: quotePhoneDisp(quote.customerPhone),
            adults, children: kids, quantity: kids + adults, rugCount,
            orderStatus: 'active', customerNotes: quote.customerNotes || '', notes: quote.notes || '',
            sketches, selectedProducts: [], participantGroups: [],
            logs: kind ? mapOrderLog(attach.order.actionLog) : [],
            ...(tufting ? { sketchUpload: mapSketchUploadWindow(attach.order), orderUrl: sketchLinkFor(id) } : {}),
            ...(ceramics ? { ceramicPhotos: mapCeramicPhotosForDashboard(attach.order), pickupItems: [] } : {}),
            paidTotal: Number(quote.paidAmount) || 0,
            quoteDetails: {
                attachKind: kind,
                sketchLink: tufting ? sketchLinkFor(id) : '',
                quoteNumber: quote.quoteNumber || '',
                tag: birthday ? 'יום הולדת' : 'אירוע פרטי',
                workshop: quote.requestedWorkshop || '',
                rugSize: quoteRugSize(quote),
                closed: !!quote.workshopClosed,
                address: [quote.eventLocation, quote.eventAddress].filter(Boolean).join(', '),
                outsideStudio: venueModeOf(quote) === 'outside',
                venuePlace: venueModeOf(quote) === 'outside' ? 'מחוץ לסטודיו' : 'בסטודיו',
                venueFloor: quote.venueFloor || '',
                venueApartment: quote.venueApartment || '',
                venueNotes: quote.venueNotes || '',
                venueContactName: quote.venueContactName || '',
                venueContactPhone: quote.venueContactPhone || '',
                company: quote.companyName || '',
                extras: (quote.extras || []).map((e) => [addonEmoji[e.id], e.title || e.name].filter(Boolean).join(' ')).filter(Boolean).join(', '),
                duties: namedDuties(duties, staffNames),
                systemNotes: quote.notes || '',
                notesVisibleToStaff: !!quote.notesVisibleToStaff,
                total: Number(quote.totalAmount) || 0,
                deposit: Number(quote.depositAmount) || 0,
                balance: Number(quote.balanceAmount) || 0,
                paid: Number(quote.paidAmount) || 0,
                payment: QUOTE_PAY_LABELS[quote.paymentStatus] || '',
                signature: QUOTE_SIG_LABELS[quote.signatureStatus] || '',
            },
        },
    };
}

/** Costs stay on the server for anyone who is not a manager. Extras stay as names only. */
const CALENDAR_IMPORT_TAG = 'נוסף ידנית מיומן Wix Bookings';

function mapOrderSource(order) {
    if (order?.isQuoteOrder || order?.quoteDetails) {
        return { orderSource: 'quote', orderSourceLabel: 'הצעת מחיר' };
    }
    if (order?.isLegacyOrder) {
        return { orderSource: 'legacy', orderSourceLabel: 'יומן-ישן' };
    }
    const notes = String(order?.internalNotes || order?.notes || '');
    if (notes.includes(CALENDAR_IMPORT_TAG)) {
        return { orderSource: 'calendar', orderSourceLabel: 'יומן-ידני' };
    }
    if (order?.manualOrder) {
        return { orderSource: 'manual', orderSourceLabel: 'ידני' };
    }
    return { orderSource: 'regular', orderSourceLabel: 'הזמנה רגילה' };
}

function hideQuoteCosts(order) {
    if (!order?.quoteDetails) return order;
    const details = { ...order.quoteDetails };
    delete details.total;
    delete details.deposit;
    delete details.balance;
    delete details.paid;
    if (details.notesVisibleToStaff) return { ...order, quoteDetails: details };
    details.systemNotes = '';
    return { ...order, notes: '', quoteDetails: details };
}

async function quoteStaffNameMap(quotes) {
    const ids = [...new Set(quotes.flatMap((q) => q.assignedStaffIds || []))];
    if (!ids.length) return {};
    const res = await wixData.query('Dashboard_Roles').hasSome('_id', ids).limit(100).find(SA).catch(() => ({ items: [] }));
    const map = {};
    for (const r of res.items || []) map[r._id] = r.displayName || '';
    return map;
}

/** Drops quotes already shown by their calendar order. Sketch quotes stay: their sketches live on the quote row. */
function withoutTaggedQuotes(quotes, eventTags) {
    const shown = new Set(Object.values(eventTags).map((t) => t.quoteId));
    return quotes.filter((q) => !shown.has(q._id) || !!quoteAttachKind(q));
}

function eventTagForOrders(orders, eventTags) {
    return orders.map((o) => eventTags[o._id]).find(Boolean) || null;
}

async function calendarQuotesInRange(startDate, endDate) {
    const res = await wixData.query('Quotes').ge('eventDate', startDate).le('eventDate', endDate).ne('status', 'cancelled').limit(200).find(SA).catch(() => ({ items: [] }));
    return (res.items || []).filter((q) => q.calendarEventId);
}

// A same-day workshop stays on the dashboard until this long after it ends.
const WORKSHOP_AFTER_END_GRACE_MS = 60 * 60 * 1000;
// Pulls sessions that started late yesterday so the grace window still works after midnight.
const WORKSHOP_GRACE_LOOKBACK_MS = 12 * 60 * 60 * 1000;

function israelClockParts(date) {
    const parts = new Intl.DateTimeFormat('en-US', {
        timeZone: ISRAEL_TZ,
        hourCycle: 'h23',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
    }).formatToParts(date);
    const map = {};
    for (const p of parts) if (p.type !== 'literal') map[p.type] = p.value;
    if (map.hour === '24') map.hour = '00';
    return map;
}

/** 00:00 Asia/Jerusalem on the Israel calendar day of `date`. */
function startOfIsraelDay(date) {
    const key = new Intl.DateTimeFormat('en-CA', {
        timeZone: ISRAEL_TZ,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
    }).format(date);
    let utc = new Date(`${key}T00:00:00Z`);
    const shown = israelClockParts(utc);
    const shownAsUtc = Date.UTC(+shown.year, +shown.month - 1, +shown.day, +shown.hour, +shown.minute, +shown.second);
    utc = new Date(utc.getTime() - (shownAsUtc - utc.getTime()));
    const shown2 = israelClockParts(utc);
    const shownKey = `${shown2.year}-${shown2.month}-${shown2.day}`;
    if (shownKey !== key || shown2.hour !== '00' || shown2.minute !== '00') {
        const shown2AsUtc = Date.UTC(+shown2.year, +shown2.month - 1, +shown2.day, +shown2.hour, +shown2.minute, +shown2.second);
        const [y, m, d] = key.split('-').map(Number);
        utc = new Date(utc.getTime() - (shown2AsUtc - Date.UTC(y, m - 1, d)));
    }
    return utc;
}

function coerceDate(value) {
    if (!value) return null;
    const d = value instanceof Date ? value : new Date(value);
    return Number.isNaN(d.getTime()) ? null : d;
}

function isWorkshopStillVisible(workshop, nowMs) {
    if (typeof workshop.endTimestamp !== 'number') return true;
    return nowMs < workshop.endTimestamp + WORKSHOP_AFTER_END_GRACE_MS;
}

function hoursUntil(dateObj) {
    if (!dateObj) return null;
    const now = new Date();
    const target = new Date(dateObj);
    return (target.getTime() - now.getTime()) / (60 * 60 * 1000);
}

function normalizePhone(phone) {
    let digits = String(phone || '').replace(/\D/g, '');
    if (!digits) return '';
    if (digits.startsWith('0')) digits = '972' + digits.slice(1);
    if (!digits.startsWith('972')) digits = '972' + digits;
    return `+${digits}`;
}

function formatLogTime(isoString) {
    if (!isoString) return '';
    const d = new Date(isoString);
    const parts = new Intl.DateTimeFormat('he-IL', {
        timeZone: ISRAEL_TZ,
        day: '2-digit',
        month: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
    }).formatToParts(d);
    const get = (type) => parts.find((p) => p.type === type)?.value || '';
    return `${get('day')}/${get('month')} ${get('hour')}:${get('minute')}`;
}

async function loadWorkshopTypes() {
    const result = await wixData.query('workshops').find(SA);
    const items = result.items || [];
    const typesMap = {};
    const serviceIdToTypeId = {};

    for (const item of items) {
        const serviceIds = String(item.serviceIds || '').split(',').map(s => s.trim()).filter(Boolean);
        if (!serviceIds.length) continue;
        typesMap[item._id] = {
            id: item._id,
            title: item.workshopName || 'סדנה',
            colorHex: normalizeColorHex(item.colorTag),
            requiresSketch: item.requiresSketch !== false,
            serviceIds,
        };
        for (const sid of serviceIds) serviceIdToTypeId[sid] = item._id;
        if (serviceIds.some((id) => CANDLES_SERVICE_ID_SET.has(id)) && !serviceIdToTypeId['fd10d533-734f-4ef8-a69b-c8dad0dbf23d']) {
            serviceIds.push('fd10d533-734f-4ef8-a69b-c8dad0dbf23d');
            serviceIdToTypeId['fd10d533-734f-4ef8-a69b-c8dad0dbf23d'] = item._id;
        }
    }

    if (!Object.keys(typesMap).length) {
        typesMap.unknown = {
            id: 'unknown',
            title: 'סדנת טאפטינג',
            colorHex: '#A21CAF',
            requiresSketch: true,
            serviceIds: FALLBACK_SERVICE_IDS,
        };
        for (const sid of FALLBACK_SERVICE_IDS) serviceIdToTypeId[sid] = 'unknown';
    }

    return { typesMap, serviceIdToTypeId, allServiceIds: Object.keys(serviceIdToTypeId) };
}

/** Session whose Bookings serviceId is not listed on any workshops row. */
function resolveWorkshopType(typesMap, serviceIdToTypeId, serviceId) {
    const typeId = (serviceId && serviceIdToTypeId[serviceId]) || 'unknown';
    if (!typesMap[typeId]) {
        typesMap[typeId] = {
            id: typeId,
            title: 'סדנה',
            colorHex: '#6B7280',
            requiresSketch: false,
            serviceIds: [],
        };
    }
    return { typeId, typeInfo: typesMap[typeId] };
}

async function loadStaffNamesById() {
    const result = await wixData.query('Bookings/Staff').find(SA);
    const map = {};
    for (const s of (result.items || [])) map[s._id] = s.name;
    return map;
}

/**
 * Loads Bookings sessions and builds:
 *  - `sessions`: deduplicated list (one row per workshop slot)
 *  - `idLookup`: maps any slot id variant (sessionId, eventId, stored order id) → canonical workshop id
 *
 * Wix deprecated sessionId in favour of eventId; WorkshopOrders may store either,
 * so we must index both or orders silently fail to match (0 groups in the UI).
 */
async function loadSessions(serviceIds, startDate, endDate) {
    const options = { slotsPerDay: 100 };
    const allResults = await Promise.all(serviceIds.map(async serviceId => {
        try {
            const query = { filter: { serviceId, startDate: startDate.toISOString(), endDate: endDate.toISOString() } };
            const availability = await availabilityCalendar.queryAvailability(query, options);
            return availability.availabilityEntries || [];
        } catch (err) {
            console.error(`[dashboardService] availability error for service ${serviceId}:`, err?.message || err);
            return [];
        }
    }));

    // Dedupe by serviceId + start time, NOT by raw id: the same physical slot
    // can come back with different id variants (old sessionId vs new eventId),
    // which used to create duplicate workshop rows with orders split between
    // them. All id variants of the same slot map to one canonical id.
    const uniqueBySlotKey = new Map();
    const idLookup = {};

    for (const entries of allResults) {
        for (const entry of entries) {
            const slot = entry.slot || {};
            const anyId = slot.eventId || slot.sessionId;
            if (!anyId) continue;

            const startTs = slot.startDate ? new Date(slot.startDate).getTime() : null;
            const slotKey = startTs !== null ? `${slot.serviceId}_${startTs}` : anyId;

            let session = uniqueBySlotKey.get(slotKey);
            if (!session) {
                session = {
                    id: anyId,
                    sessionId: slot.sessionId || null,
                    eventId: slot.eventId || null,
                    serviceId: slot.serviceId,
                    start: slot.startDate ? new Date(slot.startDate) : null,
                    end: slot.endDate ? new Date(slot.endDate) : null,
                    totalSpots: entry.totalSpots || 0,
                    openSpots: entry.openSpots || 0,
                    staffId: slot.resource?._id || null,
                };
                uniqueBySlotKey.set(slotKey, session);
            } else {
                // Merge id variants from the duplicate entry into the canonical session.
                if (!session.sessionId && slot.sessionId) session.sessionId = slot.sessionId;
                if (!session.eventId && slot.eventId) session.eventId = slot.eventId;
                if (!session.staffId && slot.resource?._id) session.staffId = slot.resource._id;
            }

            if (slot.sessionId) idLookup[slot.sessionId] = session.id;
            if (slot.eventId) idLookup[slot.eventId] = session.id;
            idLookup[anyId] = session.id;
            idLookup[session.id] = session.id;
        }
    }

    return { sessions: [...uniqueBySlotKey.values()], idLookup };
}

const SESSION_MATCH_TOLERANCE_MS = 5 * 60 * 1000;

function summarizeSession(session, extra) {
    if (!session) return null;
    return {
        id: session.id,
        sessionId: session.sessionId || null,
        eventId: session.eventId || null,
        serviceId: session.serviceId || null,
        start: session.start ? session.start.toISOString() : null,
        startLabel: session.start ? `${formatDateIL(session.start)} ${formatTimeIL(session.start)}` : null,
        ...(extra || {}),
    };
}

/**
 * Same matching rules as the dashboard, plus why a match succeeded/failed.
 * Mutates idLookup on a datetime hit (same as the live grouping path).
 */
function inspectOrderSessionMatch(order, idLookup, sessions) {
    const storedId = order.sessionId || null;
    if (storedId && idLookup[storedId]) {
        return { resolvedId: idLookup[storedId], method: 'idLookup', storedId };
    }

    const orderStart = order.workshopStart ? new Date(order.workshopStart).getTime() : null;
    if (!orderStart || Number.isNaN(orderStart)) {
        return { resolvedId: null, method: null, storedId, failReason: 'missing-workshopStart' };
    }
    if (!order.serviceId) {
        return { resolvedId: null, method: null, storedId, failReason: 'missing-serviceId' };
    }

    let closest = null;
    for (const session of sessions) {
        if (session.serviceId !== order.serviceId || !session.start) continue;
        const diffMs = Math.abs(session.start.getTime() - orderStart);
        if (!closest || diffMs < closest.diffMs) closest = { session, diffMs };
        if (diffMs <= SESSION_MATCH_TOLERANCE_MS) {
            if (storedId) idLookup[storedId] = session.id;
            return {
                resolvedId: session.id,
                method: 'datetime',
                storedId,
                timeDiffMs: diffMs,
                closestSession: summarizeSession(session, { diffMs }),
            };
        }
    }

    return {
        resolvedId: null,
        method: null,
        storedId,
        failReason: closest
            ? 'datetime-out-of-tolerance'
            : (storedId ? 'sessionId-not-in-calendar' : 'no-session-for-service'),
        closestSession: closest ? summarizeSession(closest.session, { diffMs: closest.diffMs }) : null,
    };
}

/** Resolves a WorkshopOrders row to the canonical Bookings session id. */
function resolveOrderSessionId(order, idLookup, sessions) {
    return inspectOrderSessionMatch(order, idLookup, sessions).resolvedId;
}

function buildOrderMatchDiagnosis({ order, participants, match, inDateRange, queryLimitHit }) {
    const reasons = [];
    if (order.status && order.status !== 'paid') {
        reasons.push({
            code: 'not-paid',
            text: `סטטוס ב-CMS הוא "${order.status}" — הדאשבורד טוען רק הזמנות paid.`,
        });
    }
    if (order.cancelledAt) {
        reasons.push({
            code: 'cancelled',
            text: 'ההזמנה מבוטלת — מוסתרת בטבלה אלא אם מסומן "הצג הזמנות מבוטלות".',
        });
    }
    if (inDateRange === false) {
        reasons.push({
            code: 'out-of-range',
            text: 'workshopStart מחוץ לטווח התאריכים שנטען בדאשבורד.',
        });
    }
    if (queryLimitHit) {
        reasons.push({
            code: 'query-limit',
            text: 'ייתכן שההזמנה לא נטענה — שאילתת WorkshopOrders מוגבלת ל-50 רשומות.',
        });
    }
    if (!match?.resolvedId) {
        const failMap = {
            'missing-workshopStart': 'אין workshopStart — אי אפשר להתאים לסשן לפי זמן.',
            'missing-serviceId': 'אין serviceId — אי אפשר להתאים לסשן.',
            'sessionId-not-in-calendar': 'sessionId מה-CMS לא נמצא ביומן Bookings של הטווח, וגם fallback לפי תאריך נכשל.',
            'datetime-out-of-tolerance': 'נמצא סשן קרוב לאותו serviceId, אבל הפרש הזמן גדול מ-5 דקות.',
            'no-session-for-service': 'אין סשן ביומן Bookings עם אותו serviceId בטווח שנטען.',
        };
        reasons.push({
            code: match?.failReason || 'unmatched',
            text: failMap[match?.failReason] || 'ההזמנה לא הותאמה לאף סשן — לכן לא תופיע בטבלה.',
        });
    }
    const participantCount = (participants || []).filter((p) => !p.cancelledAt).length;
    const adults = order.adults || 0;
    const isOrganizerMode = !order.selectionMode || order.selectionMode === 'organizer';
    if (isOrganizerMode) {
        reasons.push({
            code: 'organizer-one-row',
            text: `זו הזמנת מארגן (selectionMode=organizer). בטבלה היא שורה אחת / קבוצה אחת — גם אם יש ${adults || participantCount || 1} מבוגרים. מספר המבוגרים הוא גודל הקבוצה, לא מספר הקבוצות.`,
        });
        if (participantCount > 1) {
            reasons.push({
                code: 'organizer-hides-participant-rows',
                text: `יש ${participantCount} רשומות ב-WorkshopParticipants, אבל במצב מארגן הן לא נספרות כשורות נפרדות. רק selectionMode=participants מציג כל רשומה כקבוצה.`,
            });
        }
    }
    if (order.selectionMode === 'participants' && participantCount === 0) {
        reasons.push({
            code: 'no-participants',
            text: 'selectionMode=participants אבל אין רשומות פעילות ב-WorkshopParticipants — ספירת הקבוצות נופלת ל-1 (ההזמנה עצמה).',
        });
    }
    return reasons;
}

/**
 * Loads every real Wix Bookings booking for the given services/date range,
 * regardless of whether it went through the new WorkshopOrders/CMS flow.
 * Used to surface "legacy" orders (booked directly via Wix Bookings, with
 * no matching WorkshopOrders record) when the dashboard's "show all orders"
 * toggle is enabled.
 */
async function loadAllServiceBookings(serviceIds, startDate, endDate) {
    if (!serviceIds.length) return [];
    const allBookings = [];
    let cursor = null;
    try {
        do {
            const response = await elevatedQueryExtendedBookings({
                ...(cursor
                    ? {}
                    : {
                        filter: {
                            'bookedEntity.item.slot.serviceId': { $in: serviceIds },
                            $and: [
                                { startDate: { $gte: startDate.toISOString() } },
                                { startDate: { $lte: endDate.toISOString() } },
                            ],
                        },
                    }),
                cursorPaging: { limit: 100, cursor },
            });
            allBookings.push(...(response.extendedBookings || []));
            cursor = response.pagingMetadata?.cursors?.next || null;
        } while (cursor);
    } catch (err) {
        console.error('[dashboardService] loadAllServiceBookings error:', err?.message || err);
        return allBookings;
    }
    return allBookings;
}

/** Maps a raw Wix Booking (not backed by a WorkshopOrders CMS record) into a dashboard-order-shaped object. */
function buildLegacyOrder(booking, resolvedSessionId) {
    const contact = booking.contactDetails || {};
    const organizerName = `${contact.firstName || ''} ${contact.lastName || ''}`.trim() || 'ללא שם (הזמנה ישנה)';
    const quantity = booking.totalParticipants || 1;
    return {
        id: `legacy_${booking._id}`,
        workshopId: resolvedSessionId,
        selectionMode: null,
        organizerName,
        organizerEmail: contact.email || '',
        organizerPhone: contact.phone || '',
        adults: quantity,
        children: 0,
        hasAdultAndChild: false,
        quantity,
        rugCount: 0,
        orderStatus: booking.status === 'CANCELED' ? 'cancelled' : 'active',
        notes: '',
        logs: [],
        sketches: [],
        participantGroups: [],
        isLegacyOrder: true,
        ...mapOrderSource({ isLegacyOrder: true }),
    };
}

/** Fetches eCom buyer info for orders missing organizer contact fields. */
async function loadEcomBuyerByOrderId(orders) {
    const cache = {};
    const needsBuyer = orders.filter(o =>
        o.ecomOrderId && (!o.organizerName || !o.organizerEmail || !o.organizerPhone)
    );
    await Promise.all(needsBuyer.map(async (order) => {
        try {
            const ecomOrder = await elevatedGetEcomOrder(order.ecomOrderId);
            const buyer = ecomOrder?.buyerInfo || ecomOrder?.billingInfo || {};
            cache[order._id] = buyer;
        } catch (err) {
            console.warn(`[dashboardService] ecom buyer fetch failed for order ${order._id}:`, err?.message || err);
        }
    }));
    return cache;
}

/** Fills missing organizer contact from eCom buyer, then WorkshopParticipants. */
function enrichOrganizerFields(order, participantsForOrder, ecomBuyer) {
    const participants = participantsForOrder || [];
    const withPhone = participants.find(p => p.phone || p.rawPhone);
    const buyerName = ecomBuyer
        ? `${ecomBuyer.firstName || ''} ${ecomBuyer.lastName || ''}`.trim()
        : '';

    let organizerName = (order.organizerName || '').trim();
    if (!organizerName) organizerName = buyerName || participants[0]?.name || '';

    const organizerEmail = (order.organizerEmail || '').trim() || ecomBuyer?.email || '';
    const organizerPhone = (order.organizerPhone || '').trim()
        || ecomBuyer?.phone
        || withPhone?.phone
        || withPhone?.rawPhone
        || '';

    return { organizerName, organizerEmail, organizerPhone };
}

/** Counts active (non-cancelled) groups for a session. */
function countSessionGroups(sessionOrders, participantsByOrderId) {
    return sessionOrders.reduce((sum, order) => {
        if (order.cancelledAt) return sum;
        const participants = (participantsByOrderId[order._id] || []).filter((p) => !p.cancelledAt);
        if (order.selectionMode === 'participants' && participants.length > 0) {
            return sum + participants.length;
        }
        return sum + 1;
    }, 0);
}

// wixData.find() returns 50 rows unless limit() is set, and hasSome rejects
// large id lists. Dashboard ranges cover many workshops, so sketches must be
// chunked and paged or later orders render as if no sketch was uploaded.
const WIX_QUERY_PAGE = 1000;
const WIX_HAS_SOME_CHUNK = 100;

function chunkValues(values, size = WIX_HAS_SOME_CHUNK) {
    const unique = [...new Set((values || []).filter(Boolean))];
    const chunks = [];
    for (let i = 0; i < unique.length; i += size) chunks.push(unique.slice(i, i + size));
    return chunks;
}

async function findAllItems(query) {
    const items = [];
    let page = await query.limit(WIX_QUERY_PAGE).find(SA);
    items.push(...(page.items || []));
    while (typeof page.hasNext === 'function' && page.hasNext()) {
        page = await page.next();
        items.push(...(page.items || []));
    }
    return items;
}

async function queryHasSomeAll(collection, field, ids) {
    const chunks = chunkValues(ids);
    if (!chunks.length) return [];
    const pages = await Promise.all(chunks.map((chunk) =>
        findAllItems(wixData.query(collection).hasSome(field, chunk))
    ));
    return pages.flat();
}

async function loadSketchesForOrders(orderIds) {
    const byOrderId = {};
    const items = await queryHasSomeAll('SketchSelections', 'orderId', orderIds);
    for (const sel of items) {
        const orderId = refId(sel.orderId);
        if (!orderId) continue;
        if (!byOrderId[orderId]) byOrderId[orderId] = [];
        byOrderId[orderId].push(sel);
    }
    return byOrderId;
}

async function loadParticipantsForOrders(orderIds) {
    const byOrderId = {};
    const items = await queryHasSomeAll('WorkshopParticipants', 'orderId', orderIds);
    for (const p of items) {
        const orderId = refId(p.orderId);
        if (!orderId) continue;
        if (!byOrderId[orderId]) byOrderId[orderId] = [];
        byOrderId[orderId].push(p);
    }
    return byOrderId;
}

/** Per-rug parent+child flag — not whole-group. rugIndex is local per participant (0..rugAllowance-1). */
function resolveSketchChildInfo(sel, participantsForOrder, order) {
    const participants = participantsForOrder || [];
    let participant = null;
    if (sel.participantId) {
        participant = participants.find((p) => p._id === sel.participantId);
    }
    if (!participant && sel.participantName) {
        participant = participants.find((p) => p.name === sel.participantName);
    }

    const rugIndex = sel.rugIndex != null ? Number(sel.rugIndex) : null;
    if (rugIndex == null || Number.isNaN(rugIndex)) {
        return { includesChild: false, childrenCount: 0 };
    }

    if (participant) {
        const groupChildren = participant.childrenCount || 0;
        if (groupChildren <= 0) return { includesChild: false, childrenCount: 0 };
        // First N rug slots in the group (by local rugIndex) are הורה+ילד.
        const includesChild = rugIndex < groupChildren;
        return { includesChild, childrenCount: includesChild ? 1 : 0 };
    }

    const orderChildren = order?.children || 0;
    if (orderChildren <= 0) return { includesChild: false, childrenCount: 0 };

    const parentChildRugs = Math.min(orderChildren, order?.rugCount || 0);
    const includesChild = rugIndex < parentChildRugs;
    return { includesChild, childrenCount: includesChild ? 1 : 0 };
}

function parseDifficultyTags(raw) {
    if (raw == null || raw === '') return '';
    if (Array.isArray(raw)) {
        const first = raw[0];
        return typeof first === 'string' ? first.trim() : String(first ?? '').trim();
    }
    if (typeof raw !== 'string') return String(raw).trim();
    const trimmed = raw.trim();
    if (!trimmed) return '';
    const tryParseArray = (value) => {
        if (typeof value !== 'string' || !value.startsWith('[')) return '';
        try {
            const parsed = JSON.parse(value);
            if (Array.isArray(parsed) && parsed.length > 0) {
                return String(parsed[0]).trim();
            }
        } catch {}
        return '';
    };
    const fromJson = tryParseArray(trimmed);
    if (fromJson) return fromJson;
    if (trimmed.startsWith('"') && trimmed.endsWith('"')) {
        try {
            const unquoted = JSON.parse(trimmed);
            if (typeof unquoted === 'string') {
                const nested = tryParseArray(unquoted);
                if (nested) return nested;
                return unquoted.trim();
            }
        } catch {}
    }
    return trimmed;
}

function getProductWixImageFromMap(productsById, productId) {
    const entry = productId ? productsById[productId] : null;
    if (!entry) return null;
    return typeof entry === 'string' ? entry : entry.image || null;
}

function resolveSketchWixFileUrl(sel, productWixImageById = {}) {
    const snapshot = parseProductSnapshot(sel?.productSnapshot);
    const candidates = [
        sel?.sketchWixFileUrl,
        snapshot?.wixFileUrl,
        snapshot?.image,
        sel?.sketchImage,
        getProductWixImageFromMap(productWixImageById, sel?.productId),
    ];
    for (const url of candidates) {
        const trimmed = String(url || '').trim();
        if (trimmed.startsWith('wix:image://')) return trimmed;
    }
    return null;
}

function isTemporarySketchUrl(url) {
    return /replicate\.(delivery|com)/i.test(String(url || ''));
}

function resolveSketchDisplayImage(sel, productWixImageById = {}) {
    const snapshot = parseProductSnapshot(sel?.productSnapshot);
    const candidates = [
        sel?.sketchImage,
        sel?.sketchWixFileUrl,
        sel?.imageUrl,
        snapshot?.imageUrl,
        snapshot?.image,
        snapshot?.wixFileUrl,
        getProductWixImageFromMap(productWixImageById, sel?.productId),
    ];
    let fallback = null;
    for (const url of candidates) {
        const converted = convertWixImageUrl(url, 1200, 1200, 85, 'fit');
        if (!converted) continue;
        if (!isTemporarySketchUrl(converted)) return converted;
        if (!fallback) fallback = converted;
    }
    return fallback;
}

async function loadProductWixImagesById(productIds) {
    const map = {};
    const products = await queryHasSomeAll('bookingProducts', '_id', productIds);
    for (const product of products) {
        map[product._id] = {
            image: String(product?.image || '').trim() || null,
            difficulty: parseDifficultyTags(product?.difficulty) || '',
            price: parseFloat(product.productName) || 0,
        };
    }
    return map;
}

function parseSelectedProductsField(raw) {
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

function mapSelectedProductsForOrder(order, productsById = {}) {
    const rawSelected = parseSelectedProductsField(order?.selectedProducts);
    return rawSelected.map((sel) => {
        const productMeta = productsById[sel.productId];
        const wixImage = sel.image || getProductWixImageFromMap(productsById, sel.productId) || null;
        const image = sel.imageUrl
            || convertWixImageUrl(wixImage, 200, 200, 75);
        const price = sel.price != null
            ? Number(sel.price) || 0
            : (productMeta && typeof productMeta === 'object' && productMeta.price != null
                ? Number(productMeta.price) || 0
                : 0);
        const difficulty = (typeof productMeta === 'object' && productMeta?.difficulty) || '';
        return {
            productId: sel.productId,
            quantity: Math.max(1, Number(sel.quantity) || 1),
            price,
            image: image || null,
            difficulty,
        };
    });
}

function mapSketch(sel, participantsForOrder, order, productWixImageById = {}) {
    const { includesChild, childrenCount } = resolveSketchChildInfo(sel, participantsForOrder, order);
    return {
        id: sel._id,
        img: resolveSketchDisplayImage(sel, productWixImageById),
        wixFileUrl: resolveSketchWixFileUrl(sel, productWixImageById),
        size: order?.quoteRugSize || sel.canvasSize || '60x60',
        status: normalizeSketchStatus(sel.sketchStatus),
        source: sel.source || 'catalog',
        frameType: sel.frameType || null,
        rugIndex: sel.rugIndex,
        participantName: sel.participantName || null,
        participantId: sel.participantId || null,
        includesChild,
        childrenCount,
        // Carried back so staff mutations (updateSketchState) can pass it
        // as expectedUpdatedDate — lets the backend detect a concurrent
        // edit (another staff member / customer) since this data was loaded.
        updatedDate: sel._updatedDate ? new Date(sel._updatedDate).toISOString() : null,
    };
}

function sortSketchesByRugIndex(sketches) {
    return (sketches || []).slice().sort((a, b) => {
        const aIdx = a.rugIndex != null ? Number(a.rugIndex) : Number.MAX_SAFE_INTEGER;
        const bIdx = b.rugIndex != null ? Number(b.rugIndex) : Number.MAX_SAFE_INTEGER;
        return aIdx - bIdx;
    });
}

/**
 * Sketch images (tufting) + selected products (ceramics) for a single order,
 * fully resolved (images, prices, child-flags) — used by the pickup-scan
 * confirmation page (pickupScheduling.js getPickupScan) so staff can see what
 * the customer actually ordered without re-deriving the logic there.
 */
export async function getOrderPickupDisplayItems(order) {
    if (!order?._id) return { sketches: [], selectedProducts: [] };

    const [sketchesByOrderId, participantsByOrderId] = await Promise.all([
        loadSketchesForOrders([order._id]),
        loadParticipantsForOrders([order._id]),
    ]);
    const rawSketches = sketchesByOrderId[order._id] || [];
    const participants = participantsByOrderId[order._id] || [];
    const rawSelected = parseSelectedProductsField(order.selectedProducts);

    const productIds = [
        ...rawSketches.map((sel) => sel.productId),
        ...rawSelected.map((sel) => sel.productId),
    ].filter(Boolean);
    const productWixImageById = await loadProductWixImagesById(productIds);

    const sketches = sortSketchesByRugIndex(
        rawSketches.map((sel) => mapSketch(sel, participants, order, productWixImageById)),
    );
    const selectedProducts = mapSelectedProductsForOrder(order, productWixImageById);

    return { sketches, selectedProducts };
}

/** Full per-group detail (contact, sketches/cups, payment, coupons, notes) for scheduling-calendar drawer. */
export async function getOrdersGroupDetails(orders) {
    const list = (orders || []).filter(o => o?._id);
    const out = {};
    if (!list.length) return out;
    const ids = list.map(o => o._id);
    const [sketchesBy, participantsBy, promoBy, ecomBy] = await Promise.all([
        loadSketchesForOrders(ids).catch(() => ({})),
        loadParticipantsForOrders(ids).catch(() => ({})),
        getPromoCouponsByOrderIds(ids).catch(() => ({})),
        loadEcomBuyerByOrderId(list).catch(() => ({})),
    ]);
    const productIds = [
        ...Object.values(sketchesBy).flat().map(s => s.productId),
        ...list.flatMap(o => parseSelectedProductsField(o.selectedProducts).map(s => s.productId)),
    ];
    const productImgs = await loadProductWixImagesById(productIds).catch(() => ({}));
    for (const order of list) {
        const parts = participantsBy[order._id] || [];
        const organizer = enrichOrganizerFields(order, parts, ecomBy[order._id]);
        const sketches = sortSketchesByRugIndex(
            (sketchesBy[order._id] || []).map(sel => mapSketch(sel, parts, order, productImgs))
        ).map(s => ({ img: s.img, size: s.size, participantName: s.participantName, status: s.status }));
        const cups = mapSelectedProductsForOrder(order, productImgs)
            .map(c => ({ image: c.image, quantity: c.quantity }));
        const promo = mapPromoCouponForDashboard(promoBy[order._id]);
        out[order._id] = {
            email: organizer.organizerEmail,
            phone: organizer.organizerPhone,
            name: organizer.organizerName,
            sketches,
            cups,
            rugCount: order.rugCount || 0,
            paidTotal: paidAmountOf(order),
            paidDiscount: order.paidDiscount || 0,
            couponCode: order.couponCode || '',
            couponName: order.couponName || '',
            promoCoupon: promo ? { code: promo.code, status: promo.status, redeemedAt: promo.redeemedAt } : null,
            customerNotes: order.customerNotes || '',
            internalNotes: order.internalNotes || '',
            orderNumber: order.ecomOrderNumber || '',
            orderUrl: order.orderUrl || '',
            checkedInAt: order.checkedInAt || null,
            participants: parts.filter(p => !p.cancelledAt).map(p => ({ name: p.name || '', phone: p.phone || p.rawPhone || '', childrenCount: p.childrenCount || 0 })),
        };
    }
    return out;
}

function buildSketchLogContext(sel, participantsForOrder, order) {
    const participants = participantsForOrder || [];
    const sketchNum = sel.rugIndex != null && sel.rugIndex !== ''
        ? Number(sel.rugIndex) + 1
        : null;
    let groupName = (sel.participantName || '').trim();
    if (!groupName && sel.participantId) {
        const participant = participants.find((p) => p._id === sel.participantId);
        groupName = (participant?.name || '').trim();
    }
    if (!groupName) groupName = (order?.organizerName || '').trim();
    if (!groupName) groupName = 'קבוצה';
    const numLabel = sketchNum != null ? `סקיצה ${sketchNum}` : 'סקיצה';
    return `${groupName} · ${numLabel}`;
}

async function logSketchOrderAction(orderId, sel, actionText, userOverride) {
    const [participantsByOrderId, order] = await Promise.all([
        loadParticipantsForOrders([orderId]),
        getItemWithRetry('WorkshopOrders', orderId, { callerLabel: 'logSketchOrderAction' }),
    ]);
    const context = buildSketchLogContext(sel, participantsByOrderId[orderId], order);
    await logOrderAction(orderId, `${context} — ${actionText}`, userOverride);
}

function mapOrderLog(actionLog) {
    return (actionLog || []).map(entry => ({
        time: formatLogTime(entry.timestamp),
        user: entry.user || 'מערכת',
        action: entry.action || '',
    }));
}

/**
 * Access control lives entirely in the CMS: the logged-in member's email must
 * match a `Dashboard_Roles.userEmail` row, or `userId` (Reference →
 * privateMembersData). `connectedStaff` (Reference → Bookings/Staff) must be
 * set — used as presence check, not for email resolution.
 */
const MEMBER_FIELDSET_OPTIONS = { fieldsets: ['FULL'] };

async function getLoggedInMember() {
    return currentMember.getMember(MEMBER_FIELDSET_OPTIONS).catch(() => null);
}

function extractMemberEmail(member) {
    if (!member) return null;
    return member.loginEmail || member.contactDetails?.emails?.[0] || null;
}

function extractMemberName(member, email) {
    if (!member) return email || null;
    const fromContact = [member.contactDetails?.firstName, member.contactDetails?.lastName]
        .filter(Boolean)
        .join(' ')
        .trim();
    if (fromContact) return fromContact;
    const nickname = (member.profile?.nickname || '').trim();
    if (nickname) return nickname;
    return email || null;
}

async function resolveStaffName(staffRef) {
    const staffId = refId(staffRef);
    if (!staffId) return null;
    try {
        const staff = await wixData.get('Bookings/Staff', staffId, SA);
        return staff?.name || null;
    } catch (_) {
        return null;
    }
}

async function findDashboardRoleForMember(member) {
    if (!member) return null;

    const email = extractMemberEmail(member);
    if (email) {
        const byEmail = await wixData.query('Dashboard_Roles').eq('userEmail', email).find(SA);
        if (byEmail.items?.[0]) return byEmail.items[0];
    }

    if (member._id) {
        const byUserId = await wixData.query('Dashboard_Roles').eq('userId', member._id).find(SA);
        if (byUserId.items?.[0]) return byUserId.items[0];
    }

    return null;
}

async function getCurrentDashboardRoleRecord(member) {
    const resolvedMember = member || await getLoggedInMember();
    if (!resolvedMember) return null;

    const role = await findDashboardRoleForMember(resolvedMember);
    if (!refId(role?.connectedStaff)) return null;

    return role;
}

async function assertDashboardAccess() {
    const role = await getCurrentDashboardRoleRecord();
    if (!role) {
        throw new Error('ACCESS_DENIED: This user is not registered in Dashboard_Roles.');
    }
    if (!hasPermission(role, 'viewDashboard')) {
        throw new Error('ACCESS_DENIED: User lacks viewDashboard permission.');
    }
    return role;
}

/**
 * Dashboard_Roles permissions — each capability is a dedicated boolean field on
 * the CMS row (viewDashboard, editSketchStatus, …). The legacy `permissions`
 * JSON object is still read as a fallback for rows not yet migrated.
 * Any key missing/undefined/null falls back to PERMISSION_DEFAULTS.
 *
 * PERMISSION_KEYS / PERMISSION_DEFAULTS moved to backend/staffRoles.js —
 * shared with employeeService.web.js (employee portal, Module F).
 */
function getRolePermissionValue(role, key) {
    if (!role) return PERMISSION_DEFAULTS[key] !== false;

    // New CMS structure: top-level boolean field on the Dashboard_Roles row.
    if (Object.prototype.hasOwnProperty.call(role, key)) {
        const direct = role[key];
        if (direct !== undefined && direct !== null) return !!direct;
    }

    // Legacy fallback: permissions JSON object (pre-migration rows).
    const perms = role.permissions;
    if (perms && typeof perms === 'object' && !Array.isArray(perms)) {
        const legacy = perms[key];
        if (legacy !== undefined && legacy !== null) return !!legacy;
    }

    return PERMISSION_DEFAULTS[key] !== false;
}

/** Normalized permissions object for the dashboard UI (always booleans). */
function buildPermissionsFromRole(role) {
    const out = {};
    for (const key of PERMISSION_KEYS) {
        out[key] = getRolePermissionValue(role, key);
    }
    return out;
}

function hasPermission(role, key) {
    return getRolePermissionValue(role, key);
}

export async function assertPermission(key) {
    const role = await assertDashboardAccess();
    if (!hasPermission(role, key)) {
        throw new Error(`PERMISSION_DENIED:${key}`);
    }
    return role;
}

/** Name of the logged-in dashboard user — for stamping "who did this" without trusting caller input. */
export async function getCurrentStaffName() {
    const member = await getLoggedInMember();
    const role = await getCurrentDashboardRoleRecord(member);
    if (!role) return null;
    const staffName = await resolveStaffName(role.connectedStaff);
    return staffName || extractMemberName(member, extractMemberEmail(member)) || null;
}

/** Paginated load — default wixData.find() caps at 50 rows. */
async function loadPaidWorkshopOrdersInRange(startDate, endDate) {
    const items = [];
    let result = await wixData.query('WorkshopOrders')
        .eq('status', 'paid')
        .ge('workshopStart', startDate)
        .le('workshopStart', endDate)
        .ascending('workshopStart')
        .limit(100)
        .find(SA);
    items.push(...(result.items || []));
    while (typeof result.hasNext === 'function' && result.hasNext()) {
        result = await result.next();
        items.push(...(result.items || []));
    }
    return { items, queryReturned: items.length };
}

/**
 * Paid in-person QR add-on purchases (backend/studioUpsellService.web.js) in
 * the same date range, grouped by matching WorkshopOrders._id when the
 * customer was identified by phone, and by sessionId when it was a staff-PIN
 * purchase with no linked WorkshopOrders record (unlinkedAddOns).
 */
async function loadAddOnOrdersInRange(startDate, endDate) {
    const items = [];
    let result = await wixData.query('StudioAddOnOrders')
        .eq('status', 'paid')
        .ge('workshopStart', startDate)
        .le('workshopStart', endDate)
        .limit(100)
        .find(SA);
    items.push(...(result.items || []));
    while (typeof result.hasNext === 'function' && result.hasNext()) {
        result = await result.next();
        items.push(...(result.items || []));
    }

    const byWorkshopOrderId = {};
    const bySessionId = {};
    for (const row of items) {
        if (row.workshopOrderId) {
            if (!byWorkshopOrderId[row.workshopOrderId]) byWorkshopOrderId[row.workshopOrderId] = [];
            byWorkshopOrderId[row.workshopOrderId].push(row);
        } else if (row.sessionId) {
            if (!bySessionId[row.sessionId]) bySessionId[row.sessionId] = [];
            bySessionId[row.sessionId].push(row);
        }
    }
    return { byWorkshopOrderId, bySessionId };
}

function mapAddOnOrderForDashboard(row) {
    return {
        id: row._id,
        items: Array.isArray(row.items) ? row.items.map((i) => ({ title: i.title, quantity: i.quantity, price: i.price })) : [],
        openAmount: Number(row.openAmount) || 0,
        total: Number(row.total) || 0,
        createdVia: row.createdVia || 'qr_customer',
        staffName: row.staffName || null,
        customerName: row.customerName || '',
        customerPhone: row.customerPhone || '',
        paidAt: row.paidAt || null,
    };
}

/**
 * Real instructor team per workshop slot — sourced from ShiftAssignments
 * (the staff-scheduling system), keyed by `${dateKey}|${workshopTypeId}`.
 * Powers the order dashboard's "צוות מדריכים" column so employees assigned
 * to a workshop can see who else is assigned to it (managers see all).
 */
/** Employee ids assigned to the session starting at `start` (rows without a session cover the whole day). */
function shiftAssigneesForSession(assignmentsByKey, start, typeId) {
    const dateKey = start ? toDateKey(new Date(start)) : null;
    if (!dateKey) return [];
    const sessionKey = canonicalSessionKey(start);
    const ids = (assignmentsByKey[`${dateKey}|${typeId}`] || [])
        .filter((a) => !a.sessionKey || a.sessionKey === sessionKey)
        .map((a) => a.employeeId);
    return [...new Set(ids)];
}

async function loadShiftInstructorsMap(startDate, endDate) {
    const fromKey = toDateKey(startDate);
    const toKey = toDateKey(endDate);
    const assignmentsByKey = {};
    if (!fromKey || !toKey) return { assignmentsByKey, employeeNameById: {} };

    const items = [];
    let result = await wixData.query('ShiftAssignments')
        .ge('dateKey', fromKey)
        .le('dateKey', toKey)
        .ne('status', 'CANCELLED')
        .limit(1000)
        .find(SA)
        .catch(() => ({ items: [] }));
    items.push(...(result.items || []));
    while (typeof result.hasNext === 'function' && result.hasNext()) {
        result = await result.next();
        items.push(...(result.items || []));
    }

    const employeeIds = new Set();
    for (const a of items) {
        if (!a.dateKey || !a.workshopTypeId || !a.employeeId) continue;
        const key = `${a.dateKey}|${a.workshopTypeId}`;
        if (!assignmentsByKey[key]) assignmentsByKey[key] = [];
        assignmentsByKey[key].push({ employeeId: a.employeeId, sessionKey: canonicalSessionKey(a.sessionStart) });
        employeeIds.add(a.employeeId);
    }

    const employeeNameById = {};
    if (employeeIds.size) {
        const rolesResult = await wixData.query('Dashboard_Roles')
            .hasSome('_id', [...employeeIds])
            .limit(1000).find(SA).catch(() => ({ items: [] }));
        for (const r of (rolesResult.items || [])) {
            employeeNameById[r._id] = r.displayName || '(ללא שם)';
        }
    }

    return { assignmentsByKey, employeeNameById };
}

/** Authoritative workshop bucket key — CMS sessionId groups all ticket variants. */
function cmsWorkshopKey(order) {
    if (order.sessionId) return `sid:${order.sessionId}`;
    const t = order.workshopStart ? new Date(order.workshopStart).getTime() : null;
    if (t && !Number.isNaN(t) && order.serviceId) return `slot:${order.serviceId}_${t}`;
    return null;
}

/** Cancelled orders keep stale times; use them only when the whole group is cancelled. */
function timingOrders(groupOrders) {
    const active = groupOrders.filter((o) => !o.cancelledAt);
    return active.length ? active : groupOrders;
}

function workshopIdFromCmsKey(cmsKey, sampleOrder) {
    if (sampleOrder?.sessionId) return sampleOrder.sessionId;
    return cmsKey.replace(/^(sid:|slot:)/, '');
}

function findCalendarSessionForOrder(order, idLookup, sessions) {
    if (order.sessionId && idLookup[order.sessionId]) {
        const id = idLookup[order.sessionId];
        return sessions.find((s) => s.id === id) || null;
    }
    const match = inspectOrderSessionMatch(order, { ...idLookup }, sessions);
    if (!match.resolvedId) return null;
    return sessions.find((s) => s.id === match.resolvedId) || null;
}

/** Pick the richest calendar slot metadata for a CMS order group. */
function pickCalendarSessionForOrderGroup(groupOrders, idLookup, sessions) {
    let best = null;
    for (const order of groupOrders) {
        const cal = findCalendarSessionForOrder(order, idLookup, sessions);
        if (!cal) continue;
        if (!best || (cal.totalSpots || 0) > (best.totalSpots || 0)) best = cal;
    }
    return best;
}

export const getInitialDashboardData = webMethod(Permissions.SiteMember, async (filters) => {
    const dashboardRole = await assertDashboardAccess();
    const canManageOrdersSystem = hasPermission(dashboardRole, 'manageOrdersSystem');
    const canViewAllStaffWorkshops = hasPermission(dashboardRole, 'viewAllStaffWorkshops');
    const hasSketchSewingSkill = hasPermission(dashboardRole, 'sketchSewingSkill');
    const myStaffId = refId(dashboardRole.connectedStaff);
    const myEmployeeId = dashboardRole._id;
    const loggedInMember = await getLoggedInMember();
    const showOrderDebug = isOrderDebugUser(loggedInMember);

    const refreshOnly = !!filters?.refreshOnly;
    const now = new Date();
    const todayStart = startOfIsraelDay(now);
    const requestedStart = filters?.dateRangeStart ? new Date(filters.dateRangeStart) : null;
    const requestedStartMs = requestedStart && !Number.isNaN(requestedStart.getTime()) ? requestedStart.getTime() : null;
    const rangeStartsBeforeToday = requestedStartMs !== null && requestedStartMs < todayStart.getTime() - 60 * 1000;
    // Default / today-forward range: keep a workshop until 1h after it ends.
    // A range that starts on a past Israel day is an explicit lookback — show it as requested.
    const hidePassedWorkshops = !rangeStartsBeforeToday && (
        requestedStartMs === null || requestedStartMs < todayStart.getTime() + 24 * 60 * 60 * 1000
    );
    const lookbackStartMs = todayStart.getTime() - WORKSHOP_GRACE_LOOKBACK_MS;
    let startDate;
    if (requestedStartMs === null) {
        startDate = new Date(lookbackStartMs);
    } else if (hidePassedWorkshops) {
        startDate = new Date(Math.min(requestedStartMs, lookbackStartMs));
    } else {
        startDate = requestedStart;
    }
    const endDate = filters?.dateRangeEnd ? new Date(filters.dateRangeEnd) : new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);

    // console.log(`[dashboardService] getInitialDashboardData${refreshOnly ? ' (refresh)' : ''}: range ${startDate.toISOString()} → ${endDate.toISOString()}`);

    const [{ typesMap, serviceIdToTypeId, allServiceIds }, staffNamesById] = await Promise.all([
        loadWorkshopTypes(),
        loadStaffNamesById(),
    ]);
    // console.log(`[dashboardService] Loaded ${Object.keys(typesMap).length} workshop type(s), serviceIds:`, allServiceIds);
    // console.log(`[dashboardService] Loaded ${Object.keys(staffNamesById).length} staff member(s):`, staffNamesById);

    const [{ sessions, idLookup }, ordersLoad, addOnOrdersLoad, shiftInstructors] = await Promise.all([
        loadSessions(allServiceIds, startDate, endDate),
        loadPaidWorkshopOrdersInRange(startDate, endDate),
        loadAddOnOrdersInRange(startDate, endDate),
        loadShiftInstructorsMap(startDate, endDate),
    ]);
    let orders = ordersLoad.items || [];
    const { assignmentsByKey: shiftAssignmentsByKey, employeeNameById: shiftEmployeeNameById } = shiftInstructors;
    const addOnsByWorkshopOrderId = addOnOrdersLoad.byWorkshopOrderId;
    const addOnsBySessionId = addOnOrdersLoad.bySessionId;
    const ordersQueryTotal = ordersLoad.queryReturned;
    const queryLimitHit = false;
    // console.log(`[dashboardService] Loaded ${sessions.length} Bookings session(s) and ${orders.length} paid WorkshopOrders record(s) in range.`);
    if (!refreshOnly) console.warn('📦 [dashboardService] Raw WorkshopOrders from CMS:', orders);

    const orderIds = orders.map(o => o._id);
    const [sketchesByOrderId, participantsByOrderId, templatesResult, currentUser, promoCouponsByOrderId, eventTags] = await Promise.all([
        loadSketchesForOrders(orderIds),
        loadParticipantsForOrders(orderIds),
        refreshOnly ? Promise.resolve(null) : wixData.query('WhatsApp_Templates').find(SA),
        refreshOnly ? Promise.resolve(null) : resolveCurrentDashboardUser(),
        getPromoCouponsByOrderIds(orderIds),
        loadEventTagsByOrderId(orders),
    ]);
    const totalSketches = Object.values(sketchesByOrderId).reduce((sum, arr) => sum + arr.length, 0);
    // console.log(`[dashboardService] Loaded ${totalSketches} SketchSelections record(s) across ${Object.keys(sketchesByOrderId).length} order(s).`);

    const allSketchSelections = Object.values(sketchesByOrderId).flat();
    const allProductIds = [
        ...allSketchSelections.map((sel) => sel.productId),
        ...orders.flatMap((order) => parseSelectedProductsField(order.selectedProducts)
            .map((sel) => sel.productId)),
    ];
    const productWixImageById = await loadProductWixImagesById(allProductIds);

    // CMS sessionId is the authoritative grouping key. Orders that share a
    // sessionId must land on one workshop row even when they were booked via
    // different ticket/service variants (e.g. parent+child vs regular adult).
    const ordersByCmsKey = {};
    const unmatchedOrders = [];
    for (const order of orders) {
        const cmsKey = cmsWorkshopKey(order);
        if (!cmsKey) {
            unmatchedOrders.push({
                orderId: order._id,
                organizerName: order.organizerName || 'ללא שם',
                failReason: 'missing-sessionId-and-slot',
            });
            continue;
        }
        if (!ordersByCmsKey[cmsKey]) ordersByCmsKey[cmsKey] = [];
        ordersByCmsKey[cmsKey].push(order);
    }

    const workshopSessions = [];
    const ordersBySessionId = {};
    const orderMatchLog = [];

    for (const [cmsKey, groupOrders] of Object.entries(ordersByCmsKey)) {
        const timing = timingOrders(groupOrders);
        const sample = timing[0];
        const workshopId = workshopIdFromCmsKey(cmsKey, sample);
        const calSession = pickCalendarSessionForOrderGroup(timing, idLookup, sessions);
        const start = calSession?.start || coerceDate(sample.workshopStart);

        if (sample.sessionId) idLookup[sample.sessionId] = workshopId;
        if (calSession) {
            idLookup[calSession.id] = workshopId;
            if (calSession.sessionId) idLookup[calSession.sessionId] = workshopId;
            if (calSession.eventId) idLookup[calSession.eventId] = workshopId;
        }

        workshopSessions.push({
            id: workshopId,
            sessionId: sample.sessionId || calSession?.sessionId || null,
            eventId: calSession?.eventId || null,
            serviceId: sample.serviceId || calSession?.serviceId || null,
            start,
            end: calSession?.end || coerceDate(sample.workshopEnd),
            totalSpots: calSession?.totalSpots || 0,
            openSpots: calSession?.openSpots || 0,
            staffId: calSession?.staffId || null,
            isSynthetic: !calSession,
            cmsKey,
        });

        ordersBySessionId[workshopId] = groupOrders;
        for (const order of groupOrders) {
            orderMatchLog.push({
                orderId: order._id,
                storedSessionId: order.sessionId,
                resolvedSessionId: workshopId,
                matchMethod: 'cms-sessionId',
                serviceId: order.serviceId,
                workshopStart: order.workshopStart,
                organizerName: order.organizerName,
            });
        }
    }

    console.warn('🔗 [dashboardService] Order → session matching (CMS sessionId first):', orderMatchLog);
    if (unmatchedOrders.length) {
        console.warn(`⚠️ [dashboardService] ${unmatchedOrders.length} paid WorkshopOrders missing sessionId/slot key:`, unmatchedOrders);
    }

    const ecomBuyerByOrderId = refreshOnly ? {} : await loadEcomBuyerByOrderId(orders);

    const workshopRows = [];
    const dashboardOrders = [];
    let missingSketchesCount = 0;
    const alertWorkshopIds = [];
    // Instructor per session — used to scope workshops/orders when the employee
    // lacks viewAllStaffWorkshops.
    const sessionStaffMap = {};
    // Employee-scheduling assignees (ShiftAssignments) per session.
    const sessionAssignedEmployeeMap = {};

    for (const session of workshopSessions) {
        const sessionId = session.id;
        sessionStaffMap[sessionId] = session.staffId || null;
        const { typeId, typeInfo } = resolveWorkshopType(typesMap, serviceIdToTypeId, session.serviceId);
        const assignedEmployeeIds = shiftAssigneesForSession(shiftAssignmentsByKey, session.start, typeId);
        sessionAssignedEmployeeMap[sessionId] = assignedEmployeeIds;
        const shiftInstructorNames = assignedEmployeeIds
            .map((id) => shiftEmployeeNameById[id])
            .filter(Boolean);

        const sessionOrders = ordersBySessionId[sessionId] || [];
        let totalSketchesNeeded = 0;
        let sketchesReady = 0;
        let sketchesSelected = 0;
        let cmsCapacity = 0;

        for (const order of sessionOrders) {
            const isCancelled = !!order.cancelledAt;
            const isCandles = isCandlesOrder(order);
            const isCeramics = isCeramicsOrder(order);
            const orderParticipants = participantsByOrderId[order._id] || [];
            const organizer = enrichOrganizerFields(order, orderParticipants, ecomBuyerByOrderId[order._id]);
            const adults = order.adults || 0;
            const children = order.children || 0;
            const selectedProducts = mapSelectedProductsForOrder(order, productWixImageById);
            const sketches = sortSketchesByRugIndex(
                (sketchesByOrderId[order._id] || []).map((sel) => mapSketch(sel, orderParticipants, order, productWixImageById))
            );
            if (!isCancelled) {
                cmsCapacity += adults + children;
                if (isCandles) {
                    // Candles orders track cups (no readiness state) — takes precedence
                    // over the type's requiresSketch flag.
                    const cupQty = selectedProducts.reduce((sum, cup) => sum + (Number(cup.quantity) || 1), 0);
                    totalSketchesNeeded += order.rugCount || 0;
                    sketchesSelected += cupQty;
                    sketchesReady += cupQty;
                } else if (typeInfo.requiresSketch) {
                    // rugCount is the authoritative "how many rugs this group ordered" —
                    // sketches.length only reflects selections created so far.
                    totalSketchesNeeded += Math.max(sketches.length, order.rugCount || 0);
                    sketchesSelected += sketches.filter(s => !!s.img).length;
                    sketchesReady += sketches.filter(s => isPreparedSketchStatus(s.status)).length;
                }
            }

            dashboardOrders.push({
                id: order._id,
                workshopId: sessionId,
                workshopType: order.workshopType || (isCandles ? 'candles' : isCeramics ? 'ceramics' : 'tufting'),
                selectionMode: order.selectionMode || null,
                ...mapOrderSource(order),
                eventTag: eventTags[order._id] || null,
                organizerName: organizer.organizerName,
                organizerEmail: organizer.organizerEmail,
                organizerPhone: organizer.organizerPhone,
                adults,
                children,
                hasAdultAndChild: adults > 0 && children > 0,
                quantity: adults + children,
                rugCount: order.rugCount || 0,
                orderStatus: order.cancelledAt ? 'cancelled' : 'active',
                pendingRescheduleStatus: order.pendingRescheduleStatus || null,
                pendingRescheduleDate: order.pendingRescheduleDate || null,
                customerRescheduleCount: order.customerRescheduleCount || 0,
                customerNotes: order.customerNotes || '',
                notes: order.internalNotes || '',
                sketchUpload: mapSketchUploadWindow(order),
                logs: mapOrderLog(order.actionLog),
                sketches,
                selectedProducts,
                pickupItems: Array.isArray(order.pickupItems) ? order.pickupItems : [],
                ceramicPhotos: mapCeramicPhotosForDashboard(order),
                pickupReadyNotifiedAt: order.pickupReadyNotifiedAt || null,
                pickupAppointments: Array.isArray(order.pickupAppointments)
                    ? order.pickupAppointments.map(({ passToken, ...appointment }) => appointment)
                    : [],
                participantGroups: orderParticipants.map(p => ({
                    id: p._id,
                    name: p.name || '',
                    phone: p.phone || p.rawPhone || '',
                    childrenCount: p.childrenCount || 0,
                    hasChildren: !!p.hasChildren,
                })),
                ecomOrderId: order.ecomOrderId || null,
                ecomOrderNumber: order.ecomOrderNumber || null,
                orderUrl: order.orderUrl || '',
                paidTotal: paidAmountOf(order),
                paidDiscount: order.paidDiscount || 0,
                couponCode: order.couponCode || null,
                couponName: order.couponName || null,
                promoCoupon: mapPromoCouponForDashboard(promoCouponsByOrderId[order._id]),
                promoCouponCode: issuedPromoCouponCode(promoCouponsByOrderId[order._id]),
                addOns: (addOnsByWorkshopOrderId[order._id] || []).map(mapAddOnOrderForDashboard),
                addOnsTotal: (addOnsByWorkshopOrderId[order._id] || []).reduce((sum, r) => sum + (Number(r.total) || 0), 0),
                // Self check-in (see backend/checkinService.web.js) — null until the
                // customer completes the QR/OTP flow at the studio.
                checkedInAt: order.checkedInAt || null,
            });
        }

        const checkedInCount = sessionOrders.filter((o) => !o.cancelledAt && !!o.checkedInAt).length;

        // Hour-based (not day-rounded) so a session 47h away isn't pushed to
        // "2 days" and accidentally excluded/included at the wrong boundary.
        const hoursToStart = session.start ? hoursUntil(session.start) : null;
        const tracksSelectionProgress = typeInfo.requiresSketch || totalSketchesNeeded > 0;
        const inAlertWindow = tracksSelectionProgress && hoursToStart !== null && hoursToStart >= 0 && hoursToStart <= 6 * 24;
        const hasMissingAlert = inAlertWindow && sketchesSelected < totalSketchesNeeded;
        const hasNotReadyAlert = typeInfo.requiresSketch && inAlertWindow && sketchesReady < totalSketchesNeeded;
        const hasAlert = hasMissingAlert;
        const isUrgent = (hasMissingAlert || hasNotReadyAlert) && hoursToStart <= 48;
        if (hasMissingAlert || hasNotReadyAlert) {
            missingSketchesCount += Math.max(0, totalSketchesNeeded - sketchesSelected);
            alertWorkshopIds.push(sessionId);
        }

        const groupsCount = countSessionGroups(sessionOrders, participantsByOrderId);
        workshopRows.push({
            id: sessionId,
            type: typeId,
            eventTag: eventTagForOrders(sessionOrders, eventTags),
            title: typeInfo.title,
            date: formatDateIL(session.start),
            time: formatTimeIL(session.start),
            endTime: formatTimeIL(session.end),
            startTimestamp: session.start ? session.start.getTime() : null,
            endTimestamp: session.end ? session.end.getTime() : null,
            maxCapacity: session.isSynthetic ? cmsCapacity : session.totalSpots,
            // currentCapacity is the REAL headcount from Wix Bookings (includes legacy,
            // non-CMS bookings). cmsCapacity counts only participants from WorkshopOrders
            // CMS records — used as the default display until "show all orders" is on.
            currentCapacity: session.isSynthetic ? cmsCapacity : (session.totalSpots - session.openSpots),
            cmsCapacity,
            groupsCount,
            allGroupsCount: groupsCount,
            waitlist: 0,
            instructors: shiftInstructorNames.length
                ? shiftInstructorNames
                : (session.staffId && staffNamesById[session.staffId] ? [staffNamesById[session.staffId]] : []),
            totalSketchesNeeded,
            sketchesSelected,
            sketchesReady,
            // Self check-in — "X/Y הגיעו" count for today's workshops (see checkedInAt above).
            checkedInCount,
            hasAlert,
            hasNotReadyAlert,
            isUrgent,
            // In-person QR add-on purchases with no matching WorkshopOrders record
            // (typically staff-PIN sales for walk-ins) — see backend/studioUpsellService.web.js.
            unlinkedAddOns: (addOnsBySessionId[sessionId] || []).map(mapAddOnOrderForDashboard),
        });
    }

    // --- Legacy orders: real Wix Bookings for these services/range that have no
    // matching WorkshopOrders CMS record (i.e. not made via the new flow).
    // Only fetched when the dashboard's "show all orders" toggle is on.
    const legacyGroupsBySessionId = {};
    if (filters?.includeAllOrders) {
        const coveredBookingIds = new Set(orders.flatMap(o => o.bookingIds || []));
        const allServiceBookings = await loadAllServiceBookings(allServiceIds, startDate, endDate);
        let legacyOrdersCount = 0;
        for (const extBooking of allServiceBookings) {
            const booking = extBooking.booking;
            if (!booking?._id || coveredBookingIds.has(booking._id)) continue;
            const slot = booking.bookedEntity?.slot || {};
            const resolvedId = idLookup[slot.eventId] || idLookup[slot.sessionId];
            if (!resolvedId) continue;
            dashboardOrders.push(buildLegacyOrder(booking, resolvedId));
            legacyGroupsBySessionId[resolvedId] = (legacyGroupsBySessionId[resolvedId] || 0) + 1;
            legacyOrdersCount++;
        }
        // console.log(`[dashboardService] Found ${legacyOrdersCount} legacy booking(s) (not in WorkshopOrders CMS, deduped by bookingId) out of ${allServiceBookings.length} total booking(s) checked.`);
    }

    // Default view: only workshop slots that have at least one WorkshopOrders CMS
    // record. "Show all" adds slots that have legacy (non-CMS) bookings too.
    // Empty calendar slots with zero bookings are never shown.
    for (const w of workshopRows) {
        w.allGroupsCount = w.groupsCount + (legacyGroupsBySessionId[w.id] || 0);
    }
    const quotesInRange = await calendarQuotesInRange(startDate, endDate);
    const calendarQuotes = withoutTaggedQuotes(quotesInRange, eventTags);
    const mergedQuoteIds = new Set(quotesInRange.filter((q) => !calendarQuotes.includes(q)).map((q) => q._id));
    if (mergedQuoteIds.size) {
        const staffNames = await quoteStaffNameMap(quotesInRange);
        for (const w of workshopRows) {
            if (!mergedQuoteIds.has(w.eventTag?.quoteId)) continue;
            const staffIds = w.eventTag.staffIds;
            w.instructors = [...new Set([...w.instructors, ...staffIds.map((i) => staffNames[i]).filter(Boolean)])];
            sessionAssignedEmployeeMap[w.id] = [...new Set([...(sessionAssignedEmployeeMap[w.id] || []), ...staffIds])];
        }
    }
    if (calendarQuotes.length) {
        const [staffNames, quoteAttachments, catalog] = await Promise.all([quoteStaffNameMap(calendarQuotes), loadQuoteAttachments(calendarQuotes), loadAddonsCatalog().catch(() => [])]);
        for (const quote of calendarQuotes) {
            const mapped = mapCalendarQuote(quote, staffNames, quoteAttachments[quote._id], catalog);
            workshopRows.push(mapped.workshop);
            dashboardOrders.push(mapped.order);
            sessionAssignedEmployeeMap[mapped.workshop.id] = mapped.staffIds;
        }
    }
    ensureQuoteWorkshopTypes(typesMap);

    const visibleWorkshopRows = workshopRows.filter(w =>
        filters?.includeAllOrders ? w.allGroupsCount > 0 : w.groupsCount > 0
    );

    // CMS workshop type ids that map to tufting Bookings services — used so
    // sketch-sewing staff can see all tufting workshops, not only their own slots.
    const tuftingTypeIds = new Set(
        Object.values(TUFTING_SERVICE_IDS)
            .map((sid) => serviceIdToTypeId[sid])
            .filter(Boolean),
    );

    // viewAllStaffWorkshops (default ON) shows every workshop. Without it, the
    // employee sees workshops they instruct or are shift-assigned to, plus all
    // tufting workshops when they hold sketchSewingSkill.
    let scopedWorkshopRows = canViewAllStaffWorkshops
        ? visibleWorkshopRows
        : visibleWorkshopRows.filter((w) => {
            const isOwnSession = myStaffId && sessionStaffMap[w.id] === myStaffId;
            const isOwnShiftAssignment = myEmployeeId && (sessionAssignedEmployeeMap[w.id] || []).includes(myEmployeeId);
            const isTufting = tuftingTypeIds.has(w.type);
            return isOwnSession || isOwnShiftAssignment || (hasSketchSewingSkill && isTufting);
        });

    if (hidePassedWorkshops) {
        const nowMs = now.getTime();
        scopedWorkshopRows = scopedWorkshopRows.filter((w) => isWorkshopStillVisible(w, nowMs));
    }

    // Recompute alerts against the scoped workshop set only.
    missingSketchesCount = 0;
    alertWorkshopIds.length = 0;
    for (const w of scopedWorkshopRows) {
        if (!w.hasAlert && !w.hasNotReadyAlert) continue;
        missingSketchesCount += Math.max(0, (w.totalSketchesNeeded || 0) - (w.sketchesSelected || 0));
        alertWorkshopIds.push(w.id);
    }

    // Nearest date/time first — sessions with no resolvable start date sink
    // to the bottom rather than breaking the sort.
    scopedWorkshopRows.sort((a, b) => {
        if (a.startTimestamp === null) return 1;
        if (b.startTimestamp === null) return -1;
        return a.startTimestamp - b.startTimestamp;
    });
    // console.log('[dashboardService] Per-workshop alert flags:', scopedWorkshopRows.map(w => ({ id: w.id, date: w.date, time: w.time, hasAlert: w.hasAlert, isUrgent: w.isUrgent, sketches: `${w.sketchesReady}/${w.totalSketchesNeeded}` })));

    // Same workshop scoping for orders. Non-managers still lose payment/coupon
    // details and the Wix eCom order id so that data never leaves the backend.
    const scopedWorkshopIds = new Set(scopedWorkshopRows.map(w => w.id));
    let scopedOrders = canViewAllStaffWorkshops
        ? dashboardOrders
        : dashboardOrders.filter(o => scopedWorkshopIds.has(o.workshopId));
    if (hidePassedWorkshops) {
        scopedOrders = scopedOrders.filter(o => scopedWorkshopIds.has(o.workshopId));
    }
    if (!canManageOrdersSystem) {
        scopedOrders = scopedOrders.map((order) => {
            const { paidTotal, paidDiscount, couponCode, couponName, promoCoupon, ecomOrderId, addOns, addOnsTotal, orderSource, orderSourceLabel, ...rest } = order;
            return hideQuoteCosts(rest);
        });
        for (const w of scopedWorkshopRows) delete w.unlinkedAddOns;
    }

    const templates = templatesResult
        ? (templatesResult.items || [])
            .map(t => mapTemplateRow(t, ORDER_NOTIFICATION_TYPE_LABELS))
            .filter(t => t.use === TEMPLATE_USE.ORDERS)
        : undefined;
    // if (!refreshOnly) console.log(`[dashboardService] Loaded ${(templates || []).length} WhatsApp template(s).`);
    // if (!refreshOnly) console.log('[dashboardService] Resolved current dashboard user:', currentUser);
    // console.log(`[dashboardService] getInitialDashboardData done: ${scopedWorkshopRows.length} workshop(s), ${scopedOrders.length} order(s), ${missingSketchesCount} missing sketch(es) across ${alertWorkshopIds.length} alerted workshop(s).`);
    if (!refreshOnly) console.warn('🧾 [dashboardService] Dashboard orders (UI-ready, with sketches):', scopedOrders);

    return {
        refreshOnly,
        workshopTypes: typesMap,
        workshops: scopedWorkshopRows,
        orders: scopedOrders,
        ...(templates ? { templates } : {}),
        alertsSummary: { count: missingSketchesCount, workshopIds: alertWorkshopIds },
        ...(currentUser ? { currentUser } : {}),
        includeAllOrders: !!filters?.includeAllOrders,
        ...(showOrderDebug ? {
            ordersDebug: {
                queryReturned: orders.length,
                queryTotal: ordersQueryTotal,
                queryLimitHit,
                unmatched: unmatchedOrders,
            },
        } : {}),
    };
});

async function resolveCurrentDashboardUser() {
    try {
        const member = await getLoggedInMember();
        if (!member) return { name: null, email: null, role: null, permissions: null, userId: null, showOrderDebug: false };

        const email = extractMemberEmail(member);
        const roleRecord = await getCurrentDashboardRoleRecord(member);
        const permissions = roleRecord ? buildPermissionsFromRole(roleRecord) : null;
        const role = roleRecord?.roleType || roleRecord?.role || null;

        let name = extractMemberName(member, email);
        if (!name && roleRecord?.connectedStaff) {
            name = await resolveStaffName(roleRecord.connectedStaff);
        }
        if (!name) name = email;

        return {
            name: name || null,
            email: email || null,
            role,
            permissions,
            userId: member._id || null,
            showOrderDebug: isOrderDebugUser(member),
        };
    } catch (err) {
        console.error('[dashboardService] resolveCurrentDashboardUser error:', err?.message || err);
        return { name: null, email: null, role: null, permissions: null, userId: null, showOrderDebug: false };
    }
}

export const getCurrentDashboardUser = webMethod(Permissions.SiteMember, async () => {
    await assertDashboardAccess();
    return resolveCurrentDashboardUser();
});

const DEBUG_SESSION_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

function isWorkshopStartInRange(workshopStart, startDate, endDate) {
    if (!workshopStart) return false;
    const t = new Date(workshopStart).getTime();
    if (Number.isNaN(t)) return false;
    return t >= startDate.getTime() && t <= endDate.getTime();
}

async function loadSiblingWorkshopOrders(order) {
    const queries = [];
    if (order.sessionId) {
        queries.push(
            wixData.query('WorkshopOrders').eq('sessionId', order.sessionId).limit(100).find(SA)
                .catch(() => ({ items: [] }))
        );
    }
    if (order.workshopStart && order.serviceId) {
        const t = new Date(order.workshopStart).getTime();
        queries.push(
            wixData.query('WorkshopOrders')
                .eq('serviceId', order.serviceId)
                .ge('workshopStart', new Date(t - SESSION_MATCH_TOLERANCE_MS))
                .le('workshopStart', new Date(t + SESSION_MATCH_TOLERANCE_MS))
                .limit(100)
                .find(SA)
                .catch(() => ({ items: [] }))
        );
    }
    const results = await Promise.all(queries);
    const byId = new Map();
    for (const result of results) {
        for (const item of (result.items || [])) byId.set(item._id, item);
    }
    return [...byId.values()];
}

function mapDebugParticipant(p) {
    return {
        id: p._id,
        name: p.name || '',
        phone: p.phone || p.rawPhone || '',
        childrenCount: p.childrenCount || 0,
        cancelledAt: p.cancelledAt || null,
        orderId: p.orderId || null,
    };
}

function expectedUiGroupCount(order, participants) {
    const active = (participants || []).filter((p) => !p.cancelledAt);
    if (order.selectionMode === 'participants' && active.length > 0) return active.length;
    return order.cancelledAt ? 0 : 1;
}

/** On-demand CMS + session-match report. Accepts WorkshopOrders or WorkshopParticipants _id. */
export const debugOrderMatch = webMethod(Permissions.SiteMember, async (orderId) => {
    await assertDashboardAccess();
    const member = await getLoggedInMember();
    if (!isOrderDebugUser(member)) {
        throw new Error('PERMISSION_DENIED:orderDebug');
    }
    if (!orderId) throw new Error('MISSING_ORDER_ID');

    let lookedUpFrom = 'order';
    let lookupParticipant = null;
    let order = await getItemWithRetry('WorkshopOrders', orderId, { callerLabel: 'debugOrderMatch' });
    if (!order) {
        lookupParticipant = await getItemWithRetry('WorkshopParticipants', orderId, { callerLabel: 'debugOrderMatch.participant' });
        if (lookupParticipant?.orderId) {
            lookedUpFrom = 'participant';
            order = await getItemWithRetry('WorkshopOrders', lookupParticipant.orderId, { callerLabel: 'debugOrderMatch.parentOrder' });
        }
    }
    if (!order) {
        return {
            ok: false,
            orderId,
            error: 'ORDER_NOT_FOUND',
            diagnosis: [{ code: 'not-found', text: 'המזהה לא נמצא ב-WorkshopOrders ולא ב-WorkshopParticipants.' }],
        };
    }

    const siblingOrders = await loadSiblingWorkshopOrders(order);
    const siblingIds = siblingOrders.map((o) => o._id);
    const [{ allServiceIds }, participantsByOrderId, sketchesByOrderId] = await Promise.all([
        loadWorkshopTypes(),
        loadParticipantsForOrders(siblingIds.length ? siblingIds : [order._id]),
        loadSketchesForOrders([order._id]),
    ]);
    const participants = participantsByOrderId[order._id] || [];
    const sketches = sketchesByOrderId[order._id] || [];

    const now = new Date();
    const workshopStart = order.workshopStart ? new Date(order.workshopStart) : null;
    const windowCenter = workshopStart && !Number.isNaN(workshopStart.getTime()) ? workshopStart : now;
    const startDate = new Date(windowCenter.getTime() - DEBUG_SESSION_WINDOW_MS);
    const endDate = new Date(windowCenter.getTime() + DEBUG_SESSION_WINDOW_MS);
    const { sessions, idLookup } = await loadSessions(allServiceIds, startDate, endDate);
    const match = inspectOrderSessionMatch(order, idLookup, sessions);

    const dashboardStart = now;
    const dashboardEnd = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
    const inDefaultDashboardRange = isWorkshopStartInRange(order.workshopStart, dashboardStart, dashboardEnd);

    const nearbySessions = sessions
        .filter((s) => !order.serviceId || s.serviceId === order.serviceId)
        .map((s) => {
            const orderTs = workshopStart && !Number.isNaN(workshopStart.getTime()) ? workshopStart.getTime() : null;
            const diffMs = orderTs && s.start ? Math.abs(s.start.getTime() - orderTs) : null;
            return summarizeSession(s, { diffMs });
        })
        .sort((a, b) => (a.diffMs ?? Infinity) - (b.diffMs ?? Infinity))
        .slice(0, 8);

    const siblingReports = siblingOrders.map((sibling) => {
        const siblingMatch = inspectOrderSessionMatch(sibling, idLookup, sessions);
        const siblingParticipants = participantsByOrderId[sibling._id] || [];
        const uiGroups = expectedUiGroupCount(sibling, siblingParticipants);
        return {
            orderId: sibling._id,
            isCurrent: sibling._id === order._id,
            organizerName: sibling.organizerName || 'ללא שם',
            status: sibling.status || null,
            cancelledAt: sibling.cancelledAt || null,
            selectionMode: sibling.selectionMode || null,
            adults: sibling.adults || 0,
            children: sibling.children || 0,
            participantCount: siblingParticipants.filter((p) => !p.cancelledAt).length,
            uiGroups,
            appearsInUi: sibling.status === 'paid' && !sibling.cancelledAt && !!siblingMatch.resolvedId,
            matchMethod: siblingMatch.method,
            failReason: siblingMatch.failReason || null,
            resolvedSessionId: siblingMatch.resolvedId,
        };
    });

    const diagnosis = buildOrderMatchDiagnosis({
        order,
        participants,
        match,
        inDateRange: inDefaultDashboardRange,
        queryLimitHit: false,
    });
    if (lookedUpFrom === 'participant') {
        diagnosis.unshift({
            code: 'looked-up-participant',
            text: `המזהה שהוזן הוא קבוצה ב-WorkshopParticipants ("${lookupParticipant.name || 'ללא שם'}"). ההזמנה האב: ${order._id}.`,
        });
    }

    const hiddenSiblings = siblingReports.filter((s) => !s.isCurrent && !s.appearsInUi);
    const visibleSiblings = siblingReports.filter((s) => !s.isCurrent && s.appearsInUi);
    const uiGroupsHere = expectedUiGroupCount(order, participants);
    diagnosis.push({
        code: 'ui-count',
        text: `בטבלה הזמנה זו אמורה להופיע כ-${uiGroupsHere} קבוצה. בסשן הזה יש ${siblingReports.length} הזמנות CMS: ${visibleSiblings.length + (match.resolvedId && order.status === 'paid' && !order.cancelledAt ? 1 : 0)} יופיעו, ${hiddenSiblings.length + (!(match.resolvedId && order.status === 'paid' && !order.cancelledAt) ? 1 : 0)} יוסתרו.`,
    });
    for (const hidden of hiddenSiblings) {
        const why = hidden.status !== 'paid'
            ? `סטטוס ${hidden.status}`
            : hidden.cancelledAt
                ? 'מבוטלת'
                : hidden.failReason || 'לא הותאמה לסשן';
        diagnosis.push({
            code: 'hidden-sibling',
            text: `הזמנת אחות חסרה ב-UI: ${hidden.organizerName} (${hidden.orderId}) — ${why}.`,
        });
    }

    return {
        ok: true,
        orderId: order._id,
        lookedUpFrom,
        lookupId: orderId,
        cms: {
            id: order._id,
            status: order.status || null,
            sessionId: order.sessionId || null,
            serviceId: order.serviceId || null,
            workshopStart: order.workshopStart || null,
            workshopStartLabel: order.workshopStart
                ? `${formatDateIL(order.workshopStart)} ${formatTimeIL(order.workshopStart)}`
                : null,
            selectionMode: order.selectionMode || null,
            adults: order.adults || 0,
            children: order.children || 0,
            rugCount: order.rugCount || 0,
            cancelledAt: order.cancelledAt || null,
            organizerName: order.organizerName || '',
            organizerEmail: order.organizerEmail || '',
            organizerPhone: order.organizerPhone || '',
            ecomOrderId: order.ecomOrderId || null,
            bookingIds: order.bookingIds || [],
        },
        match: {
            resolvedSessionId: match.resolvedId,
            method: match.method,
            failReason: match.failReason || null,
            storedSessionId: match.storedId,
            timeDiffMs: match.timeDiffMs ?? null,
            closestSession: match.closestSession || null,
            inDefaultDashboardRange,
            sessionsLoaded: sessions.length,
            uiGroups: uiGroupsHere,
        },
        participants: participants.map(mapDebugParticipant),
        siblingOrders: siblingReports,
        sketchesCount: sketches.length,
        nearbySessions,
        diagnosis,
    };
});

export async function logOrderAction(orderId, action, userOverride) {
    const order = await getItemWithRetry('WorkshopOrders', orderId, { callerLabel: 'logOrderAction' });
    if (!order) return;

    let userName = userOverride;
    if (!userName) {
        const current = await resolveCurrentDashboardUser();
        userName = current.name || current.email || 'מערכת';
    }

    const timestamp = new Date().toISOString();
    // console.log(`[dashboardService] ${formatLogTime(timestamp)} • ${userName}: ${action}`);

    const entry = { timestamp, user: userName, action };
    const actionLog = [entry, ...(order.actionLog || [])].slice(0, 200);
    await wixData.update('WorkshopOrders', { ...order, actionLog }, SA);
}

export const updateSketchState = webMethod(Permissions.SiteMember, async (orderId, sketchId, newStatus, options) => {
    const role = await assertPermission('editSketchStatus');
    // console.log(`[dashboardService] updateSketchState: order=${orderId} sketch=${sketchId} newStatus="${newStatus}"`);

    if (!SKETCH_STATUSES.includes(newStatus)) {
        throw new Error(`INVALID_STATUS:${newStatus}`);
    }

    if (newStatus === SKETCH_STATUS.REJECTED && !hasPermission(role, 'rejectSketchStatus')) {
        throw new Error('PERMISSION_DENIED:rejectSketchStatus');
    }

    const sel = await wixData.get('SketchSelections', sketchId, SA);
    if (!sel) throw new Error('Sketch not found');

    const orderForPickup = await getItemWithRetry('WorkshopOrders', orderId, { callerLabel: 'updateSketchState' });
    const pickupItem = (orderForPickup?.pickupItems || []).find((item) => item.key === `sketch:${sketchId}`);
    const workshopDayCollected = (pickupItem?.state === 'collected' && pickupItem?.collectedVia === 'workshop_day')
        || normalizeSketchStatus(sel.sketchStatus) === SKETCH_STATUS.COLLECTED_ON_WORKSHOP_DAY;
    if (pickupItem?.state === 'collected' && !workshopDayCollected) {
        throw new Error('COLLECTED:הפריט נאסף ולא ניתן לשנות את הסטטוס.');
    }

    if (options?.expectedUpdatedDate && sel._updatedDate) {
        const expected = new Date(options.expectedUpdatedDate).getTime();
        const actual = new Date(sel._updatedDate).getTime();
        if (expected !== actual) {
            throw new Error('CONFLICT:Sketch was modified by someone else — please refresh.');
        }
    }

    if (newStatus === SKETCH_STATUS.AWAITING_PICKUP) {
        throw new Error('AWAITING_VIA_PICKUP:הסטטוס "ממתינה לאיסוף" נקבע רק אחרי שליחת הודעת האיסוף.');
    }

    const tuftingOrder = orderForPickup?.workshopType
        ? orderForPickup.workshopType === 'tufting'
        : isTuftingServiceId(orderForPickup?.serviceId);
    if (newStatus === SKETCH_STATUS.COLLECTED_ON_WORKSHOP_DAY) {
        if (!tuftingOrder) throw new Error('TUFTING_ONLY:הסטטוס "נאסף ביום הסדנה" זמין רק לסדנת טאפטינג.');
        const startMs = orderForPickup?.workshopStart ? new Date(orderForPickup.workshopStart).getTime() : 0;
        if (!startMs || startMs > Date.now()) {
            throw new Error('WORKSHOP_NOT_STARTED:ניתן לסמן "נאסף ביום הסדנה" רק לאחר שהסדנה התחילה.');
        }
    }
    const NEAR_END_BLOCKED = new Set([
        SKETCH_STATUS.OPEN,
        SKETCH_STATUS.PREPARING,
        SKETCH_STATUS.READY,
        SKETCH_STATUS.REJECTED,
    ]);
    const endMs = orderForPickup?.workshopEnd ? new Date(orderForPickup.workshopEnd).getTime() : 0;
    if (tuftingOrder && endMs && Date.now() >= endMs - 30 * 60 * 1000 && NEAR_END_BLOCKED.has(newStatus)) {
        throw new Error('STATUS_LOCKED_NEAR_END:בחצי השעה שלפני סיום הסדנה ואחריה לא ניתן לבחור בסטטוס הזה.');
    }

    if (workshopDayCollected && newStatus !== SKETCH_STATUS.COLLECTED_ON_WORKSHOP_DAY && orderForPickup) {
        const pickupItems = (orderForPickup.pickupItems || []).filter((it) => it.key !== `sketch:${sketchId}`);
        orderForPickup.pickupItems = pickupItems;
        await mergePatchWorkshopOrder(orderId, { pickupItems }, 'updateSketchState.clearWorkshopDayCollection');
    }

    if (newStatus === SKETCH_STATUS.REJECTED) {
        const updated = await wixData.update('SketchSelections', {
            ...sel,
            sketchImage: null,
            sketchWixFileUrl: null,
            productId: null,
            productSnapshot: null,
            sketchStatus: SKETCH_STATUS.OPEN,
            isLocked: false,
        }, SA);

        await logSketchOrderAction(orderId, sel, 'לא מאושרת לביצוע — הסקיצה נמחקה', options?.user);

        // NOTE: the old "send a custom WhatsApp message on reject" option was
        // removed — Meta doesn't allow sending admin-typed free text outside
        // an approved WhatsApp template, and no approved template exists for
        // this rejection notice. Rejecting a sketch no longer sends WhatsApp.

        return { sketch: mapSketch(updated, (await loadParticipantsForOrders([orderId]))[orderId], await getItemWithRetry('WorkshopOrders', orderId, { callerLabel: 'updateSketchState(rejected)' }), await loadProductWixImagesById([updated.productId])) };
    }

    const updated = await wixData.update('SketchSelections', {
        ...sel,
        sketchStatus: newStatus,
        isLocked: isLockedStatus(newStatus),
    }, SA);

    if (newStatus === SKETCH_STATUS.COLLECTED_ON_WORKSHOP_DAY && orderForPickup) {
        const key = `sketch:${sketchId}`;
        const rugNum = sel.rugIndex != null && sel.rugIndex !== '' ? Number(sel.rugIndex) + 1 : null;
        const label = rugNum ? `שטיח ${rugNum}` : 'שטיח';
        const now = new Date().toISOString();
        const byKey = new Map((orderForPickup.pickupItems || []).map((it) => [it.key, it]));
        const prev = byKey.get(key) || {};
        byKey.set(key, { ...prev, key, label: prev.label || label, state: 'collected', collectedAt: now, collectedVia: 'workshop_day' });
        await mergePatchWorkshopOrder(orderId, { pickupItems: [...byKey.values()] }, 'updateSketchState.collectedOnWorkshopDay');
    }

    const statusLog = newStatus === SKETCH_STATUS.COLLECTED_ON_WORKSHOP_DAY
        ? `סטטוס שונה ל"${newStatus}" — הפריט סומן כנאסף ביום הסדנה`
        : `סטטוס שונה ל"${newStatus}"`;
    await logSketchOrderAction(orderId, sel, statusLog, options?.user);

    const [participantsByOrderId, orderRecord, productWixImageById] = await Promise.all([
        loadParticipantsForOrders([orderId]),
        getItemWithRetry('WorkshopOrders', orderId, { callerLabel: 'updateSketchState' }),
        loadProductWixImagesById([updated.productId]),
    ]);
    return { sketch: mapSketch(updated, participantsByOrderId[orderId], orderRecord, productWixImageById) };
});

export const deleteSketchImage = webMethod(Permissions.SiteMember, async (orderId, sketchId, options) => {
    await assertPermission('deleteSketchImage');
    // console.log(`[dashboardService] deleteSketchImage: order=${orderId} sketch=${sketchId}`);

    const sel = await wixData.get('SketchSelections', sketchId, SA);
    if (!sel) throw new Error('Sketch not found');

    const updated = await wixData.update('SketchSelections', {
        ...sel,
        sketchImage: null,
        sketchWixFileUrl: null,
        productId: null,
        productSnapshot: null,
        sketchStatus: SKETCH_STATUS.OPEN,
        isLocked: false,
    }, SA);

    await logSketchOrderAction(orderId, sel, 'תמונת הסקיצה נמחקה על ידי העובד', options?.user);
    const [participantsByOrderId, orderRecord] = await Promise.all([
        loadParticipantsForOrders([orderId]),
        getItemWithRetry('WorkshopOrders', orderId, { callerLabel: 'deleteSketchImage' }),
    ]);
    return { sketch: mapSketch(updated, participantsByOrderId[orderId], orderRecord) };
});

const SA_CONSISTENT = { suppressAuth: true, consistentRead: true };
const SKETCH_UPLOAD_FRAME_TYPES = ['square', 'rectangle', 'rectangleLandscape', 'rectanglePortrait', 'circle', 'custom'];
const SKETCH_FRAME_LABELS = {
    square: 'ריבוע',
    rectangle: 'מלבן',
    rectangleLandscape: 'מלבן-רוחב',
    rectanglePortrait: 'מלבן-אורך',
    circle: 'עיגול',
    custom: 'צורני',
};
const SKETCH_UPLOAD_MAX_DATAURL_LENGTH = 480 * 1024;

/**
 * Staff upload/replace of a sketch image. Uploads to Media Manager, then
 * re-reads the CURRENT CMS record (consistent read) and updates only the
 * image/frame/status fields on top of it — every other field is preserved.
 */
export const replaceSketchImage = webMethod(Permissions.SiteMember, async (orderId, sketchId, imageBase64, frameType, options) => {
    const role = await assertPermission('editSketchStatus');

    if (!SKETCH_UPLOAD_FRAME_TYPES.includes(frameType)) throw new Error('INVALID_FRAME_TYPE');
    if (typeof imageBase64 !== 'string' || !/^data:image\/(png|jpe?g|webp);base64,/.test(imageBase64)) {
        throw new Error('INVALID_IMAGE');
    }
    if (imageBase64.length > SKETCH_UPLOAD_MAX_DATAURL_LENGTH) throw new Error('IMAGE_TOO_LARGE');

    // Empty slot (no SketchSelections row yet): sketchId is falsy and a new row is created.
    const isNew = !sketchId;
    let before = null;
    let hadImage = false;
    const orderForPickup = await getItemWithRetry('WorkshopOrders', orderId, { callerLabel: 'replaceSketchImage' });
    if (!orderForPickup) throw new Error('Order not found');

    if (!isNew) {
        before = await wixData.get('SketchSelections', sketchId, SA_CONSISTENT);
        if (!before) throw new Error('Sketch not found');
        if (before.orderId && orderId && before.orderId !== orderId) throw new Error('Sketch does not belong to order');

        hadImage = !!(before.sketchImage || before.sketchWixFileUrl || parseProductSnapshot(before.productSnapshot)?.image);
        if (hadImage && !hasPermission(role, 'deleteSketchImage')) throw new Error('PERMISSION_DENIED:deleteSketchImage');

        const collected = (orderForPickup.pickupItems || []).some((item) => item.key === `sketch:${sketchId}` && item.state === 'collected');
        if (collected) throw new Error('COLLECTED:הפריט נאסף ולא ניתן להחליף את הסקיצה.');

        if (options?.expectedUpdatedDate && before._updatedDate) {
            if (new Date(options.expectedUpdatedDate).getTime() !== new Date(before._updatedDate).getTime()) {
                throw new Error('CONFLICT:Sketch was modified by someone else — please refresh.');
            }
        }
    }

    const uploaded = await uploadBase64ImageToWixMedia(
        imageBase64,
        `sketch-${sketchId || orderId}-${Date.now()}.jpg`,
        { folder: '/studio-happy/sketch-uploads', source: 'dashboard-sketch-upload' },
    );

    let updated;
    let logSel;
    if (isNew) {
        // Pick the first free order-level rug slot (re-read right before insert).
        const existingRows = await wixData.query('SketchSelections').eq('orderId', orderId).limit(200).find(SA_CONSISTENT);
        const used = new Set((existingRows.items || []).filter((r) => !r.participantId).map((r) => Number(r.rugIndex)));
        let rugIndex = 0;
        while (used.has(rugIndex)) rugIndex += 1;
        if (rugIndex >= (orderForPickup.rugCount || 0)) throw new Error('NO_FREE_SLOT:אין מקום פנוי לסקיצה בהזמנה זו.');

        updated = await wixData.insert('SketchSelections', {
            orderId,
            workshopOrder: orderId,
            rugIndex,
            participantId: null,
            productId: null,
            productSnapshot: { image: uploaded.publicUrl, wixFileUrl: uploaded.fileUrl },
            sketchImage: uploaded.publicUrl,
            sketchWixFileUrl: uploaded.fileUrl,
            canvasSize: '60x60',
            requestedCanvasSize: null,
            previousCanvasSize: '60x60',
            upgradePaymentId: null,
            upgradePaymentStatus: null,
            upgradePaymentRequestedAt: null,
            selectionStatus: 'selected',
            sketchStatus: SKETCH_STATUS.OPEN,
            participantName: null,
            phoneNumber: null,
            confirmedAt: new Date(),
            source: 'upload',
            frameType,
        }, SA);
        logSel = updated;
    } else {
        // Pull the latest record again right before writing (upload can take a while).
        const sel = await wixData.get('SketchSelections', sketchId, SA_CONSISTENT);
        if (!sel) throw new Error('Sketch not found');
        const snapshot = parseProductSnapshot(sel.productSnapshot) || {};
        updated = await wixData.update('SketchSelections', {
            ...sel,
            sketchImage: uploaded.publicUrl,
            sketchWixFileUrl: uploaded.fileUrl,
            productSnapshot: { ...snapshot, image: uploaded.publicUrl, wixFileUrl: uploaded.fileUrl },
            productId: null,
            frameType,
            sketchStatus: SKETCH_STATUS.OPEN,
            isLocked: false,
        }, SA);
        logSel = sel;
    }

    await logSketchOrderAction(orderId, logSel, hadImage ? 'הסקיצה הוחלפה בתמונה שהועלתה על ידי העובד' : 'הועלתה תמונת סקיצה על ידי העובד', options?.user);

    const [participantsByOrderId, orderRecord] = await Promise.all([
        loadParticipantsForOrders([orderId]),
        getItemWithRetry('WorkshopOrders', orderId, { callerLabel: 'replaceSketchImage(result)' }),
    ]);
    return { sketch: mapSketch(updated, participantsByOrderId[orderId], orderRecord) };
});

/** Staff edit of a sketch's rug shape only — re-reads the current record and changes frameType alone. */
export const updateSketchFrameType = webMethod(Permissions.SiteMember, async (orderId, sketchId, frameType, options) => {
    await assertPermission('editSketchStatus');
    if (!SKETCH_UPLOAD_FRAME_TYPES.includes(frameType)) throw new Error('INVALID_FRAME_TYPE');

    const sel = await wixData.get('SketchSelections', sketchId, SA_CONSISTENT);
    if (!sel) throw new Error('Sketch not found');
    if (sel.orderId && orderId && sel.orderId !== orderId) throw new Error('Sketch does not belong to order');

    if (options?.expectedUpdatedDate && sel._updatedDate) {
        if (new Date(options.expectedUpdatedDate).getTime() !== new Date(sel._updatedDate).getTime()) {
            throw new Error('CONFLICT:Sketch was modified by someone else — please refresh.');
        }
    }

    const updated = await wixData.update('SketchSelections', { ...sel, frameType }, SA);
    await logSketchOrderAction(orderId, sel, `צורת השטיח שונתה ל"${SKETCH_FRAME_LABELS[frameType]}" על ידי העובד`, options?.user);

    const [participantsByOrderId, orderRecord] = await Promise.all([
        loadParticipantsForOrders([orderId]),
        getItemWithRetry('WorkshopOrders', orderId, { callerLabel: 'updateSketchFrameType' }),
    ]);
    return { sketch: mapSketch(updated, participantsByOrderId[orderId], orderRecord) };
});

const SKETCH_SIZES = ['60x60', '90x90'];
const SESSION_SKETCH_90_LIMIT = 5;

/** Reserved 90x90 slots across every order in the same workshop session. */
async function countSession90Reserved(sessionId, excludeSelectionId) {
    if (!sessionId) return 0;
    const orders = await wixData.query('WorkshopOrders').eq('sessionId', sessionId).limit(1000).find(SA);
    const orderIds = (orders.items || []).map((o) => o._id);
    if (!orderIds.length) return 0;
    const sels = await wixData.query('SketchSelections').hasSome('orderId', orderIds).limit(1000).find(SA);
    return (sels.items || []).filter((s) => s._id !== excludeSelectionId
        && (s.canvasSize === '90x90' || s.requestedCanvasSize === '90x90')
        && s.upgradePaymentStatus !== 'failed').length;
}

/**
 * Admin-only manual size change (e.g. paid by Bit outside the site). A manual
 * 90x90 is stored as a paid upgrade so the customer flow treats it as final;
 * 60x60 clears any upgrade state so the customer can upgrade again later.
 */
export const updateSketchSize = webMethod(Permissions.SiteMember, async (orderId, sketchId, newSize, note, options) => {
    await assertPermission('manageOrdersSystem');
    const cleanNote = String(note || '').trim().slice(0, 300);

    // Quote workshops: one rug size for the whole workshop.
    if (isQuoteOrderId(orderId)) {
        if (!QUOTE_RUG_SIZES.includes(newSize)) throw new Error(`INVALID_SIZE:${newSize}`);
        const quote = await wixData.get('Quotes', quoteIdFromOrderId(orderId), SA_CONSISTENT);
        if (!quote) throw new Error('Quote not found');
        const saved = await wixData.update('Quotes', { ...quote, rugSize: newSize }, SA);
        await syncQuoteRugSize(saved);
        await logOrderAction(orderId, `גודל השטיח לסדנה שונה ל-${newSize} על ידי מנהל${cleanNote ? ` — הערה: ${cleanNote}` : ''}`, options?.user);
        return { rugSize: newSize };
    }

    if (!SKETCH_SIZES.includes(newSize)) throw new Error(`INVALID_SIZE:${newSize}`);

    const sel = await wixData.get('SketchSelections', sketchId, SA_CONSISTENT);
    if (!sel) throw new Error('Sketch not found');

    if (options?.expectedUpdatedDate && sel._updatedDate) {
        if (new Date(options.expectedUpdatedDate).getTime() !== new Date(sel._updatedDate).getTime()) {
            throw new Error('CONFLICT:Sketch was modified by someone else — please refresh.');
        }
    }

    const order = await getItemWithRetry('WorkshopOrders', orderId, { callerLabel: 'updateSketchSize' });
    if (!order) throw new Error('Order not found');
    const collected = (order.pickupItems || []).some((item) => item.key === `sketch:${sketchId}` && item.state === 'collected');
    if (collected) throw new Error('COLLECTED:הפריט נאסף ולא ניתן לשנות את הגודל.');

    const oldSize = sel.canvasSize || '60x60';
    if (oldSize === newSize && !(newSize === '90x90' && sel.upgradePaymentStatus !== 'paid')) {
        throw new Error('NO_CHANGE:הסקיצה כבר בגודל שנבחר.');
    }

    let overCapacity = false;
    if (newSize === '90x90') {
        const reserved = await countSession90Reserved(order.sessionId, sel._id);
        overCapacity = reserved >= SESSION_SKETCH_90_LIMIT;
    }

    const patch = newSize === '90x90'
        ? {
            canvasSize: '90x90',
            requestedCanvasSize: null,
            previousCanvasSize: '60x60',
            upgradePaymentStatus: 'paid',
            upgradePaymentRequestedAt: null,
        }
        : {
            canvasSize: '60x60',
            requestedCanvasSize: null,
            previousCanvasSize: '60x60',
            upgradePaymentStatus: null,
            upgradePaymentId: null,
            upgradePaymentRequestedAt: null,
        };

    const updated = await wixData.update('SketchSelections', {
        ...sel,
        ...patch,
        sizeChangeNote: cleanNote || null,
        sizeChangedAt: new Date(),
    }, SA);

    await logSketchOrderAction(
        orderId,
        sel,
        `גודל הסקיצה שונה מ-${oldSize} ל-${newSize} על ידי מנהל${cleanNote ? ` — הערה: ${cleanNote}` : ''}${overCapacity ? ` (⚠ חריגה ממכסת ${SESSION_SKETCH_90_LIMIT} סקיצות 90x90 לסדנה)` : ''}`,
        options?.user,
    );

    const [participantsByOrderId, orderRecord, productWixImageById] = await Promise.all([
        loadParticipantsForOrders([orderId]),
        getItemWithRetry('WorkshopOrders', orderId, { callerLabel: 'updateSketchSize.reload' }),
        loadProductWixImagesById([updated.productId]),
    ]);
    return {
        sketch: mapSketch(updated, participantsByOrderId[orderId], orderRecord, productWixImageById),
        overCapacity,
    };
});

export const updateOrderInternalNotes = webMethod(Permissions.SiteMember, async (orderId, text, options) => {
    await assertPermission('editOrderNotes');

    const order = await getItemWithRetry('WorkshopOrders', orderId, { callerLabel: 'updateOrderInternalNotes' });
    if (!order) throw new Error('Order not found');
    await wixData.update('WorkshopOrders', { ...order, internalNotes: text || '' }, SA);
    await logOrderAction(orderId, 'הערות פנימיות עודכנו', options?.user);
    return { success: true };
});

function mapSketchUploadWindow(order) {
    const state = getSketchUploadWindowState(order);
    if (!state) return null;
    const iso = (d) => (d ? new Date(d).toISOString() : null);
    return {
        open: state.open,
        overridden: state.overridden,
        deadline: iso(state.deadline),
        originalDeadline: iso(state.originalDeadline),
        overrideUntil: iso(state.overrideUntil),
    };
}

/** Opens sketch upload for an order until `untilIso` (null/'' closes the override). */
export const setSketchUploadOverride = webMethod(Permissions.SiteMember, async (orderId, untilIso, options) => {
    await assertPermission('editSketchStatus');

    const order = await getItemWithRetry('WorkshopOrders', orderId, { callerLabel: 'setSketchUploadOverride' });
    if (!order) throw new Error('Order not found');

    const fmt = (d) => new Date(d).toLocaleString('he-IL', {
        timeZone: 'Asia/Jerusalem', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit',
    });

    // Close the manual opening.
    if (!untilIso) {
        const prev = order.sketchUploadOverrideUntil;
        const updatedClosed = await wixData.update('WorkshopOrders', { ...order, sketchUploadOverrideUntil: null }, SA);
        await logOrderAction(
            orderId,
            prev
                ? `פתיחת העלאת הסקיצות נסגרה ידנית (הייתה פתוחה עד ${fmt(prev)})`
                : 'פתיחת העלאת הסקיצות נסגרה ידנית',
            options?.user,
        );
        return { success: true, sketchUpload: mapSketchUploadWindow(updatedClosed) };
    }

    const until = new Date(untilIso);
    if (Number.isNaN(until.getTime())) throw new Error('INVALID_DATE');
    if (until.getTime() <= Date.now()) throw new Error('INVALID_DATE:התאריך שנבחר כבר עבר');

    // Ready sketches: staff must choose whether they become editable.
    const sels = (await wixData.query('SketchSelections').eq('orderId', orderId).limit(1000).find(SA_CONSISTENT)).items;
    const readySels = sels.filter((s) => normalizeSketchStatus(s.sketchStatus) === SKETCH_STATUS.READY);
    const allowReadyEdit = options?.allowReadyEdit;
    let reopened = 0;
    if (readySels.length) {
        if (allowReadyEdit === true) {
            for (const s of readySels) {
                await wixData.update('SketchSelections', { ...s, sketchStatus: SKETCH_STATUS.OPEN, isLocked: false }, SA);
                reopened++;
            }
        } else if (allowReadyEdit === false) {
            const openCount = sels.filter((s) => normalizeSketchStatus(s.sketchStatus) === SKETCH_STATUS.OPEN).length
                + Math.max(0, (Number(order.rugCount) || 0) - sels.length);
            if (!openCount) {
                throw new Error('INVALID_DATE:אין סקיצה בסטטוס "פתוח לשינויים". יש לשנות לפחות סקיצה אחת לסטטוס זה לפני פתיחת ההעלאה.');
            }
        } else {
            throw new Error('INVALID_DATE:יש לבחור האם לאפשר עריכה של סקיצות מוכנות.');
        }
    }

    const updated = await wixData.update('WorkshopOrders', { ...order, sketchUploadOverrideUntil: until }, SA);
    const readyNote = !readySels.length
        ? ''
        : allowReadyEdit
            ? ` · עריכת סקיצות מוכנות מותרת (${reopened} הוחזרו ל"פתוח לשינויים")`
            : ' · רק סקיצות "פתוח לשינויים" ניתנות לעריכה';
    await logOrderAction(orderId, `העלאת סקיצות נפתחה עד ${fmt(until)}${readyNote}`, options?.user);
    return { success: true, sketchUpload: mapSketchUploadWindow(updated) };
});

// The dashboard's "send WhatsApp" button only (re)sends this one
// customer-facing approved template — Meta doesn't allow sending
// admin-typed free text or a choice of template outside an approved
// WhatsApp template.
const DASHBOARD_SENDABLE_TEMPLATE = 'order_confirmed';
const DASHBOARD_SENDABLE_TEMPLATE_LABEL = 'אישור הזמנה';

/** Sends (or resends) the fixed "אישור הזמנה" ManyChat template. */
export const sendDashboardWhatsApp = webMethod(Permissions.SiteMember, async (orderId, phone, options) => {
    await assertPermission('sendWhatsApp');
    // console.log(`[dashboardService] sendDashboardWhatsApp: order=${orderId} phone=${phone} template=${DASHBOARD_SENDABLE_TEMPLATE}`);

    const targetPhone = normalizePhone(phone);
    if (!targetPhone) throw new Error('Invalid phone number');
    if (isQuoteOrderId(orderId)) throw new Error('הזמנה מהצעת מחיר — אין אישור הזמנה רגיל. לשליחת קישור סקיצות השתמשו בכפתור "שלח קישור סקיצות".');

    const order = await getItemWithRetry('WorkshopOrders', orderId, { callerLabel: 'sendDashboardWhatsApp' });
    if (!order) throw new Error('Order not found');

    const result = await sendOrderConfirmationManyChat(order);

    if (!result?.sent) {
        await logOrderAction(orderId, `❌ הודעת WhatsApp (${DASHBOARD_SENDABLE_TEMPLATE_LABEL}) לא נשלחה ל-${targetPhone} (${result?.reason || 'unknown'}${result?.error ? `: ${result.error}` : ''})`, options?.user);
        throw new Error(`שליחת ההודעה נכשלה (${result?.reason || 'unknown'})`);
    }

    await logOrderAction(orderId, `הודעת WhatsApp (${DASHBOARD_SENDABLE_TEMPLATE_LABEL}) נשלחה ל-${targetPhone}`, options?.user);
    return { success: true };
});

/**
 * Quote row (tufting only): sends the sketch-selection link (phone-OTP entry, same as a regular
 * tufting order) to the phone that made the quote, using the customer_quote_sketch_link template.
 */
export const sendQuoteSketchLinkFromDashboard = webMethod(Permissions.SiteMember, async (orderId, options) => {
    await assertPermission('sendWhatsApp');
    if (!isQuoteOrderId(orderId)) throw new Error('BAD_REQUEST: ההזמנה אינה מהצעת מחיר.');

    const quote = await wixData.get('Quotes', quoteIdFromOrderId(orderId), SA).catch(() => null);
    if (!quote) throw new Error('NOT_FOUND: הצעת המחיר לא נמצאה.');
    if (quoteAttachKind(quote) !== 'tufting') throw new Error('BAD_REQUEST: קישור סקיצות זמין רק להצעה עם סדנת טאפטינג.');

    const result = await sendQuoteSketchLink(quote);
    const current = await resolveCurrentDashboardUser();
    const actor = options?.user || current.name || current.email || 'מערכת';
    if (!result.sent) {
        await logOrderAction(orderId, `❌ קישור לבחירת סקיצות לא נשלח (${result.reason || 'unknown'}${result.error ? `: ${result.error}` : ''})`, actor);
        throw new Error(`שליחת הקישור נכשלה (${result.reason || 'unknown'})`);
    }
    await logOrderAction(orderId, `קישור לבחירת סקיצות נשלח בוואטסאפ ל-${quotePhoneDisp(quote.customerPhone)}`, actor);
    await writeQuoteLog(quote._id, 'sketch_link_sent', { orderId, auto: false }, { type: 'admin', name: actor });
    return { success: true };
});

// --- "טאפטינג + קרמיקה במתנה" promo coupon actions ---------------------

/** Resends the existing promo coupon's WhatsApp + email notifications for a tufting order. */
export const resendPromoCoupon = webMethod(Permissions.SiteMember, async (orderId, options) => {
    await assertPermission('sendWhatsApp');

    const coupon = await getPromoCouponForOrder(orderId);
    if (!coupon) throw new Error('לא נמצא קופון מבצע עבור הזמנה זו');
    if (coupon.status !== 'issued') throw new Error(`לא ניתן לשלוח שוב — סטטוס הקופון: ${coupon.status}`);

    const [waResult, emailResult] = await Promise.all([
        sendTuftingPromoCouponManyChat(coupon),
        sendTuftingPromoCouponEmail(coupon),
    ]);

    const ok = !!waResult?.sent || !!emailResult?.sent;
    if (ok) await markPromoCouponSent(coupon._id);

    // Both legs return { sent: false, reason: 'no-marketing-consent' } when the
    // customer never opted in via the checkout "subscribe to marketing"
    // checkbox (see marketingConsentService.web.js) — surfaced distinctly since
    // it's an expected/legal-compliance outcome, not a delivery failure.
    const noConsent = !ok && waResult?.reason === 'no-marketing-consent' && emailResult?.reason === 'no-marketing-consent';

    await logOrderAction(
        orderId,
        ok
            ? `קופון המבצע (${coupon.code}) נשלח שוב ${waResult?.sent ? 'ב-WhatsApp' : ''}${waResult?.sent && emailResult?.sent ? ' + ' : ''}${emailResult?.sent ? 'במייל' : ''}`
            : noConsent
                ? `⚠️ קופון המבצע (${coupon.code}) לא נשלח — הלקוח/ה לא אישר/ה דיוור בצ'ק-אאוט`
                : `❌ שליחה חוזרת של קופון המבצע (${coupon.code}) נכשלה`,
        options?.user,
    );
    if (!ok) {
        throw new Error(noConsent
            ? 'הלקוח/ה לא אישר/ה קבלת דיוור בצ׳ק-אאוט — לא ניתן לשלוח את הקופון אוטומטית. אפשר למסור לו/ה את הקוד ישירות.'
            : 'שליחת הקופון נכשלה בוואטסאפ ובמייל');
    }
    return { success: true, whatsapp: !!waResult?.sent, email: !!emailResult?.sent };
});

/** Cancels the promo coupon issued for a tufting order — e.g. after a no-show. */
export const cancelPromoCouponNoShow = webMethod(Permissions.SiteMember, async (orderId, options) => {
    await assertPermission('sendWhatsApp');

    const coupon = await getPromoCouponForOrder(orderId);
    if (!coupon) throw new Error('לא נמצא קופון מבצע עבור הזמנה זו');
    if (coupon.status !== 'issued') throw new Error(`הקופון כבר במצב: ${coupon.status}`);

    const result = await cancelPromoCouponsForOrder(orderId, 'no_show');
    await logOrderAction(orderId, `קופון המבצע (${coupon.code}) בוטל — אי-הגעה לסדנת הטאפטינג`, options?.user);
    return { success: true, cancelled: result.cancelled };
});

/**
 * Dashboard "ביטול" button on a pending reschedule request — see
 * rescheduleService.web.js (which already writes its own actionLog entry).
 */
export const cancelRescheduleRequest = webMethod(Permissions.SiteMember, async (orderId) => {
    await assertPermission('editOrderNotes');
    return cancelRescheduleRequestCore(orderId);
});

/** Order dashboard — open reschedule requests awaiting manager review. */
export const getPendingRescheduleRequests = webMethod(Permissions.SiteMember, async () => {
    await assertPermission('manageScheduling');
    return listPendingRescheduleRequests();
});

/** Order dashboard — approve, only after the manager confirms the manual booking/credit update. */
export const approveRescheduleRequest = webMethod(Permissions.SiteMember, async (orderId, manualActionConfirmed) => {
    const role = await assertPermission('manageScheduling');
    const current = await resolveCurrentDashboardUser();
    return approveReschedule(orderId, {
        actorName: current.name || role.displayName || 'מנהל/ת',
        manualActionConfirmed,
    });
});

/** Order dashboard — reject, restores the customer's free reschedule. */
export const rejectRescheduleRequest = webMethod(Permissions.SiteMember, async (orderId, reason) => {
    const role = await assertPermission('manageScheduling');
    const current = await resolveCurrentDashboardUser();
    return rejectReschedule(orderId, {
        actorName: current.name || role.displayName || 'מנהל/ת',
        reason,
    });
});

export const getTemplates = webMethod(Permissions.SiteMember, async () => {
    await assertDashboardAccess();

    const result = await wixData.query('WhatsApp_Templates').find(SA);
    return (result.items || [])
        .map(t => mapTemplateRow(t, ORDER_NOTIFICATION_TYPE_LABELS))
        .filter(t => t.use === TEMPLATE_USE.ORDERS);
});

export const saveTemplate = webMethod(Permissions.SiteMember, async (template) => {
    await assertPermission('manageTemplates');

    const use = assertTemplateUse(template?.use, TEMPLATE_USE.ORDERS);
    const data = {
        title: template.title,
        messageBody: template.body,
        isSystem: !!template.isSystem,
        use,
    };
    let saved;
    if (template.id) {
        const existing = await wixData.get('WhatsApp_Templates', template.id, SA);
        if (!existing) throw new Error('Template not found');
        if (resolveTemplateUse(existing) !== TEMPLATE_USE.ORDERS) {
            throw new Error('Cannot edit an employee-system template from the orders dashboard');
        }
        saved = await wixData.update('WhatsApp_Templates', { ...existing, ...data }, SA);
    } else {
        saved = await wixData.insert('WhatsApp_Templates', data, SA);
    }
    return mapTemplateRow(saved);
});

export const deleteTemplate = webMethod(Permissions.SiteMember, async (templateId) => {
    await assertPermission('manageTemplates');

    const existing = await wixData.get('WhatsApp_Templates', templateId, SA);
    if (!existing) throw new Error('Template not found');
    if (existing.isSystem) throw new Error('Cannot delete a system template');
    await wixData.remove('WhatsApp_Templates', templateId, SA);
    return { success: true };
});

/** Resolves a Wix media file URL for download (never a public CDN URL). */
async function resolveSketchDownloadFileUrl(fileUrl, sketchId) {
    const trimmed = String(fileUrl || '').trim();
    if (trimmed.startsWith('wix:image://')) return trimmed;

    if (!sketchId) return null;

    const sel = await wixData.get('SketchSelections', sketchId, SA);
    if (!sel) return null;

    const productWixImageById = await loadProductWixImagesById([sel.productId]);
    return resolveSketchWixFileUrl(sel, productWixImageById);
}

export const getSketchDownloadUrl = webMethod(Permissions.SiteMember, async (fileUrl, options) => {
    await assertDashboardAccess();

    const wixFileUrl = await resolveSketchDownloadFileUrl(fileUrl, options?.sketchId);
    if (!wixFileUrl) {
        throw new Error('INVALID_FILE_URL: Sketch image requires a Wix media file URL (wix:image://).');
    }

    const expirationTime = options?.expirationTime != null ? Number(options.expirationTime) : null;
    const downloadedFileName = options?.downloadedFileName ? String(options.downloadedFileName) : null;
    const expiredTokenRedirectUrl = options?.expiredTokenRedirectUrl
        ? String(options.expiredTokenRedirectUrl)
        : null;

    const downloadUrl = await mediaManager.getDownloadUrl(
        wixFileUrl,
        expirationTime,
        downloadedFileName,
        expiredTokenRedirectUrl,
    );
    if (!downloadUrl) {
        throw new Error('DOWNLOAD_URL_UNAVAILABLE');
    }
    return downloadUrl;
});

/**
 * One-time backfill: populate WorkshopOrders.sketches multi-reference from
 * existing SketchSelections.orderId values. Safe to re-run — inserting an
 * existing reference is a no-op on Wix Data's side.
 */
export const backfillOrderSketchesReferences = webMethod(Permissions.SiteMember, async () => {
    await assertDashboardAccess();

    const ordersResult = await wixData.query('WorkshopOrders').find(SA);
    let linked = 0;
    let failed = 0;
    for (const order of (ordersResult.items || [])) {
        const sketchesResult = await wixData.query('SketchSelections').eq('orderId', order._id).find(SA);
        for (const sel of (sketchesResult.items || [])) {
            try {
                await wixData.insertReference('WorkshopOrders', 'sketches', order._id, sel._id, SA);
                linked++;
            } catch (err) {
                failed++;
                console.error('[dashboardService] backfill insertReference failed:', order._id, sel._id, err?.message || err);
            }
        }
    }
    return { linked, failed };
});

// ------------------------------------------------------------------------
// Global order search ("חיפוש לפי שם / טלפון / מספר הזמנה") + the "איסוף
// פריטים" pickup-queue tab. Both need the same shape as
// getInitialDashboardData's { workshops, orders } so the dashboard's
// existing table/side-panel/pickup-modal rendering can display them as-is —
// enrichOrdersIntoDashboardPayload() below re-implements that mapping for an
// arbitrary (date-range-independent) set of raw WorkshopOrders rows, reusing
// every per-order helper already used by the main loader.
//
// Without viewAllStaffWorkshops, search and the pickup queue use the same
// own-workshop scope as the main loader, except the Wix Bookings calendar
// staffId check (isOwnSession), which needs calendar sessions skipped here.
// ------------------------------------------------------------------------

const SEARCH_RAW_LIMIT = 60;
const SEARCH_RESULT_LIMIT = 40;
const PICKUP_QUEUE_LOOKBACK_DAYS = 60;

/** Without viewAllStaffWorkshops, only tufting (with sketchSewingSkill) or own shift-assigned workshops. */
function scopeRawOrdersForRole(rawOrders, ctx) {
    const { canViewAllStaffWorkshops, hasSketchSewingSkill, myEmployeeId, serviceIdToTypeId, tuftingTypeIds, assignmentsByKey } = ctx;
    if (canViewAllStaffWorkshops) return rawOrders;
    return rawOrders.filter((order) => {
        const typeId = serviceIdToTypeId[order.serviceId] || 'unknown';
        if (hasSketchSewingSkill && tuftingTypeIds.has(typeId)) return true;
        const assignedIds = shiftAssigneesForSession(assignmentsByKey, order.workshopStart, typeId);
        return !!myEmployeeId && assignedIds.includes(myEmployeeId);
    });
}

/**
 * Maps a flat list of raw WorkshopOrders rows into { workshops, orders } — same shape getInitialDashboardData returns,
 * but grouped purely from each order's own workshopStart/workshopEnd/serviceId
 * (no Wix Bookings calendar lookup), so results can come from any date range.
 */
async function enrichOrdersIntoDashboardPayload(rawOrders, { typesMap, serviceIdToTypeId, canManageOrdersSystem }) {
    if (!rawOrders.length) return { workshops: [], orders: [] };

    const orderIds = rawOrders.map((o) => o._id);
    const [sketchesByOrderId, participantsByOrderId, promoCouponsByOrderId, ecomBuyerByOrderId, eventTags] = await Promise.all([
        loadSketchesForOrders(orderIds),
        loadParticipantsForOrders(orderIds),
        getPromoCouponsByOrderIds(orderIds),
        loadEcomBuyerByOrderId(rawOrders),
        loadEventTagsByOrderId(rawOrders),
    ]);

    const allSketchSelections = Object.values(sketchesByOrderId).flat();
    const allProductIds = [
        ...allSketchSelections.map((sel) => sel.productId),
        ...rawOrders.flatMap((order) => parseSelectedProductsField(order.selectedProducts).map((sel) => sel.productId)),
    ];
    const productWixImageById = await loadProductWixImagesById(allProductIds);

    const ordersByCmsKey = {};
    for (const order of rawOrders) {
        const cmsKey = cmsWorkshopKey(order);
        if (!cmsKey) continue;
        if (!ordersByCmsKey[cmsKey]) ordersByCmsKey[cmsKey] = [];
        ordersByCmsKey[cmsKey].push(order);
    }

    const dashboardOrders = [];
    const workshopRows = [];

    for (const [cmsKey, groupOrders] of Object.entries(ordersByCmsKey)) {
        const sample = timingOrders(groupOrders)[0];
        const workshopId = workshopIdFromCmsKey(cmsKey, sample);
        const { typeId, typeInfo } = resolveWorkshopType(typesMap, serviceIdToTypeId, sample.serviceId);
        const start = sample.workshopStart ? new Date(sample.workshopStart) : null;
        const end = sample.workshopEnd ? new Date(sample.workshopEnd) : null;

        let totalSketchesNeeded = 0;
        let sketchesReady = 0;
        let sketchesSelected = 0;
        let cmsCapacity = 0;

        for (const order of groupOrders) {
            const isCancelled = !!order.cancelledAt;
            const isCandles = isCandlesOrder(order);
            const isCeramics = isCeramicsOrder(order);
            const orderParticipants = participantsByOrderId[order._id] || [];
            const organizer = enrichOrganizerFields(order, orderParticipants, ecomBuyerByOrderId[order._id]);
            const adults = order.adults || 0;
            const children = order.children || 0;
            const selectedProducts = mapSelectedProductsForOrder(order, productWixImageById);
            const sketches = sortSketchesByRugIndex(
                (sketchesByOrderId[order._id] || []).map((sel) => mapSketch(sel, orderParticipants, order, productWixImageById))
            );
            if (!isCancelled) {
                cmsCapacity += adults + children;
                if (isCandles) {
                    const cupQty = selectedProducts.reduce((sum, cup) => sum + (Number(cup.quantity) || 1), 0);
                    totalSketchesNeeded += order.rugCount || 0;
                    sketchesSelected += cupQty;
                    sketchesReady += cupQty;
                } else if (typeInfo.requiresSketch) {
                    totalSketchesNeeded += Math.max(sketches.length, order.rugCount || 0);
                    sketchesSelected += sketches.filter((s) => !!s.img).length;
                    sketchesReady += sketches.filter((s) => isPreparedSketchStatus(s.status)).length;
                }
            }

            dashboardOrders.push({
                id: order._id,
                workshopId,
                workshopType: order.workshopType || (isCandles ? 'candles' : isCeramics ? 'ceramics' : 'tufting'),
                selectionMode: order.selectionMode || null,
                ...mapOrderSource(order),
                eventTag: eventTags[order._id] || null,
                organizerName: organizer.organizerName,
                organizerEmail: organizer.organizerEmail,
                organizerPhone: organizer.organizerPhone,
                adults,
                children,
                hasAdultAndChild: adults > 0 && children > 0,
                quantity: adults + children,
                rugCount: order.rugCount || 0,
                orderStatus: order.cancelledAt ? 'cancelled' : 'active',
                pendingRescheduleStatus: order.pendingRescheduleStatus || null,
                pendingRescheduleDate: order.pendingRescheduleDate || null,
                customerRescheduleCount: order.customerRescheduleCount || 0,
                customerNotes: order.customerNotes || '',
                notes: order.internalNotes || '',
                sketchUpload: mapSketchUploadWindow(order),
                logs: mapOrderLog(order.actionLog),
                sketches,
                selectedProducts,
                pickupItems: Array.isArray(order.pickupItems) ? order.pickupItems : [],
                ceramicPhotos: mapCeramicPhotosForDashboard(order),
                pickupReadyNotifiedAt: order.pickupReadyNotifiedAt || null,
                pickupAppointments: Array.isArray(order.pickupAppointments)
                    ? order.pickupAppointments.map(({ passToken, ...appointment }) => appointment)
                    : [],
                participantGroups: orderParticipants.map((p) => ({
                    id: p._id,
                    name: p.name || '',
                    phone: p.phone || p.rawPhone || '',
                    childrenCount: p.childrenCount || 0,
                    hasChildren: !!p.hasChildren,
                })),
                workshopStart: start ? start.toISOString() : null,
                ecomOrderId: order.ecomOrderId || null,
                ecomOrderNumber: order.ecomOrderNumber || null,
                orderUrl: order.orderUrl || '',
                paidTotal: paidAmountOf(order),
                paidDiscount: order.paidDiscount || 0,
                couponCode: order.couponCode || null,
                couponName: order.couponName || null,
                promoCoupon: mapPromoCouponForDashboard(promoCouponsByOrderId[order._id]),
                promoCouponCode: issuedPromoCouponCode(promoCouponsByOrderId[order._id]),
                addOns: [],
                addOnsTotal: 0,
            });
        }

        const groupsCount = countSessionGroups(groupOrders, participantsByOrderId);
        const hoursToStart = start ? hoursUntil(start) : null;
        const tracksSelectionProgress = typeInfo.requiresSketch || totalSketchesNeeded > 0;
        const inAlertWindow = tracksSelectionProgress && hoursToStart !== null && hoursToStart >= 0 && hoursToStart <= 6 * 24;
        const hasMissingAlert = inAlertWindow && sketchesSelected < totalSketchesNeeded;
        const hasNotReadyAlert = typeInfo.requiresSketch && inAlertWindow && sketchesReady < totalSketchesNeeded;

        workshopRows.push({
            id: workshopId,
            type: typeId,
            eventTag: eventTagForOrders(groupOrders, eventTags),
            title: typeInfo.title,
            date: start ? formatDateIL(start) : '',
            time: start ? formatTimeIL(start) : '',
            endTime: end ? formatTimeIL(end) : '',
            startTimestamp: start ? start.getTime() : null,
            maxCapacity: cmsCapacity,
            currentCapacity: cmsCapacity,
            cmsCapacity,
            groupsCount,
            allGroupsCount: groupsCount,
            waitlist: 0,
            instructors: [],
            totalSketchesNeeded,
            sketchesSelected,
            sketchesReady,
            hasAlert: hasMissingAlert,
            hasNotReadyAlert,
            isUrgent: (hasMissingAlert || hasNotReadyAlert) && hoursToStart !== null && hoursToStart <= 48,
            unlinkedAddOns: [],
        });
    }

    let orders = dashboardOrders;
    let workshops = workshopRows;
    if (!canManageOrdersSystem) {
        orders = orders.map(({ paidTotal, paidDiscount, couponCode, couponName, promoCoupon, ecomOrderId, addOns, addOnsTotal, orderSource, orderSourceLabel, ...rest }) => rest);
        workshops = workshops.map(({ unlinkedAddOns, ...rest }) => rest);
    }

    return { workshops, orders };
}

/**
 * Digits safe to pass to contains() on a phone field.
 * Empty for trunk/operator prefixes only: 0, 05, 050–059, and the +972 / 972 forms of those.
 * Anything longer (0523, 3813929, +97252381…) is returned without the country code and leading 0,
 * so it matches 052… and +97252… storage.
 */
function getPhoneContainsNeedle(raw) {
    const digits = String(raw || '').replace(/\D/g, '');
    if (!digits) return '';
    let core = digits;
    if (core.startsWith('972')) core = core.slice(3);
    if (core.startsWith('0')) core = core.slice(1);
    if (!core || core === '5' || /^5\d$/.test(core) || core.length < 3) return '';
    return core;
}

function isOnlyBlockedPhonePrefix(raw) {
    const trimmed = String(raw || '').trim();
    if (!trimmed || !/^[\d\s+\-().]+$/.test(trimmed)) return false;
    const digits = trimmed.replace(/\D/g, '');
    if (!digits) return false;
    let core = digits;
    if (core.startsWith('972')) core = core.slice(3);
    if (core.startsWith('0')) core = core.slice(1);
    return core === '' || core === '5' || /^5\d$/.test(core);
}

function storedPhoneContainsNeedle(storedPhone, needle) {
    if (!storedPhone || !needle) return false;
    let core = String(storedPhone).replace(/\D/g, '');
    if (core.startsWith('972')) core = core.slice(3);
    if (core.startsWith('0')) core = core.slice(1);
    return core.includes(needle);
}

/**
 * Global order search — matches organizerName, a partial organizerPhone
 * (contains, any Israeli format), the ecomOrderNumber, and
 * WorkshopParticipants.name/phone. Prefix-only input (0 / 05 / 05x) is ignored.
 * Not limited to any date range — always searches every PAID WorkshopOrders record.
 */
export const searchDashboardOrders = webMethod(Permissions.SiteMember, async (rawQuery) => {
    const dashboardRole = await assertDashboardAccess();
    const canManageOrdersSystem = hasPermission(dashboardRole, 'manageOrdersSystem');
    const canViewAllStaffWorkshops = hasPermission(dashboardRole, 'viewAllStaffWorkshops');
    const hasSketchSewingSkill = hasPermission(dashboardRole, 'sketchSewingSkill');
    const myEmployeeId = dashboardRole._id;

    const query = String(rawQuery || '').trim();
    if (query.length < 2 || isOnlyBlockedPhonePrefix(query)) return { workshops: [], orders: [] };

    const digits = query.replace(/\D/g, '');
    const phoneNeedle = getPhoneContainsNeedle(query);
    const lowerQuery = query.toLowerCase();
    const byId = new Map();

    try {
        const nameResult = await wixData.query('WorkshopOrders')
            .eq('status', 'paid')
            .contains('organizerName', query)
            .descending('workshopStart')
            .limit(SEARCH_RAW_LIMIT)
            .find(SA);
        nameResult.items.forEach((it) => byId.set(it._id, it));
    } catch (err) {
        console.warn('[dashboardService] searchDashboardOrders name query failed:', err?.message || err);
    }

    const participantOrderIds = new Set();
    try {
        const participantQueries = [
            wixData.query('WorkshopParticipants').contains('name', query).limit(SEARCH_RAW_LIMIT).find(SA),
        ];
        if (phoneNeedle) {
            participantQueries.push(wixData.query('WorkshopParticipants').contains('phone', phoneNeedle).limit(SEARCH_RAW_LIMIT).find(SA));
            participantQueries.push(wixData.query('WorkshopParticipants').contains('rawPhone', phoneNeedle).limit(SEARCH_RAW_LIMIT).find(SA));
        }
        const participantResults = await Promise.all(participantQueries);
        participantResults.forEach((r) => (r.items || []).forEach((p) => {
            if (p.orderId) participantOrderIds.add(p.orderId);
        }));
    } catch (err) {
        console.warn('[dashboardService] searchDashboardOrders participant query failed:', err?.message || err);
    }

    if (phoneNeedle || digits.length >= 2) {
        try {
            if (phoneNeedle) {
                const r = await wixData.query('WorkshopOrders')
                    .eq('status', 'paid').contains('organizerPhone', phoneNeedle).limit(SEARCH_RAW_LIMIT).find(SA);
                r.items.forEach((it) => byId.set(it._id, it));
            }
            const r1 = await wixData.query('WorkshopOrders')
                .eq('status', 'paid').eq('ecomOrderNumber', digits).limit(SEARCH_RAW_LIMIT).find(SA);
            r1.items.forEach((it) => byId.set(it._id, it));
            const numeric = Number(digits);
            if (Number.isFinite(numeric)) {
                const r2 = await wixData.query('WorkshopOrders')
                    .eq('status', 'paid').eq('ecomOrderNumber', numeric).limit(SEARCH_RAW_LIMIT).find(SA);
                r2.items.forEach((it) => byId.set(it._id, it));
            }
        } catch (err) {
            console.warn('[dashboardService] searchDashboardOrders phone/orderNumber query failed:', err?.message || err);
        }
    }

    if (participantOrderIds.size) {
        try {
            const r = await wixData.query('WorkshopOrders')
                .eq('status', 'paid').hasSome('_id', [...participantOrderIds]).limit(SEARCH_RAW_LIMIT).find(SA);
            r.items.forEach((it) => byId.set(it._id, it));
        } catch (err) {
            console.warn('[dashboardService] searchDashboardOrders participant→order query failed:', err?.message || err);
        }
    }

    let matched = [...byId.values()].filter((o) => {
        const nameMatch = (o.organizerName || '').toLowerCase().includes(lowerQuery);
        const phoneMatch = !!phoneNeedle && storedPhoneContainsNeedle(o.organizerPhone, phoneNeedle);
        const orderNumMatch = digits.length >= 2 && String(o.ecomOrderNumber || '').includes(digits);
        return nameMatch || phoneMatch || orderNumMatch || participantOrderIds.has(o._id);
    });

    matched.sort((a, b) => {
        const at = a.workshopStart ? new Date(a.workshopStart).getTime() : 0;
        const bt = b.workshopStart ? new Date(b.workshopStart).getTime() : 0;
        return bt - at;
    });

    const { typesMap, serviceIdToTypeId } = await loadWorkshopTypes();
    const tuftingTypeIds = new Set(
        Object.values(TUFTING_SERVICE_IDS).map((sid) => serviceIdToTypeId[sid]).filter(Boolean)
    );

    let assignmentsByKey = {};
    if (!canViewAllStaffWorkshops && matched.length) {
        const starts = matched.map((o) => (o.workshopStart ? new Date(o.workshopStart).getTime() : null)).filter(Boolean);
        if (starts.length) {
            const minDate = new Date(Math.min(...starts));
            const maxDate = new Date(Math.max(...starts));
            assignmentsByKey = (await loadShiftInstructorsMap(minDate, maxDate)).assignmentsByKey;
        }
    }

    const scoped = scopeRawOrdersForRole(matched, {
        canViewAllStaffWorkshops, hasSketchSewingSkill, myEmployeeId, serviceIdToTypeId, tuftingTypeIds, assignmentsByKey,
    }).slice(0, SEARCH_RESULT_LIMIT);

    const payload = await enrichOrdersIntoDashboardPayload(scoped, { typesMap, serviceIdToTypeId, canManageOrdersSystem });
    const shownTags = Object.fromEntries(payload.orders.filter((o) => o.eventTag).map((o) => [o.id, o.eventTag]));
    const quoteHits = withoutTaggedQuotes(await searchCalendarQuotes(query), shownTags);
    const visibleHits = canViewAllStaffWorkshops ? quoteHits : quoteHits.filter((q) => (q.assignedStaffIds || []).includes(myEmployeeId));
    if (visibleHits.length) {
        const [staffNames, quoteAttachments, catalog] = await Promise.all([quoteStaffNameMap(visibleHits), loadQuoteAttachments(visibleHits), loadAddonsCatalog().catch(() => [])]);
        for (const quote of visibleHits) {
            const mapped = mapCalendarQuote(quote, staffNames, quoteAttachments[quote._id], catalog);
            payload.workshops.push(mapped.workshop);
            const quoteOrder = canManageOrdersSystem ? mapped.order : hideQuoteCosts(mapped.order);
            if (!canManageOrdersSystem) {
                delete quoteOrder.orderSource;
                delete quoteOrder.orderSourceLabel;
            }
            payload.orders.push(quoteOrder);
        }
    }
    return payload;
});

async function searchCalendarQuotes(query) {
    const digits = String(query || '').replace(/\D/g, '');
    const jobs = [wixData.query('Quotes').ne('status', 'cancelled').contains('customerName', query).limit(50).find(SA)];
    if (digits.length >= 3) jobs.push(wixData.query('Quotes').ne('status', 'cancelled').contains('customerPhone', digits.replace(/^0/, '972')).limit(50).find(SA));
    const num = Number(digits);
    if (digits && Number.isFinite(num)) jobs.push(wixData.query('Quotes').ne('status', 'cancelled').eq('quoteNumber', num).limit(20).find(SA));
    const results = await Promise.all(jobs.map((p) => p.catch(() => ({ items: [] }))));
    const byId = new Map();
    for (const res of results) for (const q of res.items || []) if (q.calendarEventId) byId.set(q._id, q);
    return [...byId.values()];
}

/**
 * "איסוף פריטים" tab — every paid, non-cancelled tufting (incl. טאפטינג שבת)
 * / ceramics order whose workshop already ended, within the last
 * PICKUP_QUEUE_LOOKBACK_DAYS days. Candles orders have no per-item pickup
 * flow and are excluded (see order-manager-dashboard.js supportsPickup).
 */
export const getPickupQueue = webMethod(Permissions.SiteMember, async () => {
    const dashboardRole = await assertDashboardAccess();
    const canManageOrdersSystem = hasPermission(dashboardRole, 'manageOrdersSystem');
    const canViewAllStaffWorkshops = hasPermission(dashboardRole, 'viewAllStaffWorkshops');
    const hasSketchSewingSkill = hasPermission(dashboardRole, 'sketchSewingSkill');
    const myEmployeeId = dashboardRole._id;

    const now = new Date();
    const startDate = new Date(now.getTime() - PICKUP_QUEUE_LOOKBACK_DAYS * 24 * 60 * 60 * 1000);

    const items = [];
    let result = await wixData.query('WorkshopOrders')
        .eq('status', 'paid')
        .ge('workshopStart', startDate)
        .le('workshopStart', now)
        .descending('workshopStart')
        .limit(100)
        .find(SA);
    items.push(...(result.items || []));
    while (typeof result.hasNext === 'function' && result.hasNext()) {
        result = await result.next();
        items.push(...(result.items || []));
    }

    const candidateOrders = items.filter((order) => {
        if (order.cancelledAt) return false;
        const type = order.workshopType || (isCandlesOrder(order) ? 'candles' : isCeramicsOrder(order) ? 'ceramics' : 'tufting');
        return type === 'tufting' || type === 'ceramics';
    });

    const { typesMap, serviceIdToTypeId } = await loadWorkshopTypes();
    const tuftingTypeIds = new Set(
        Object.values(TUFTING_SERVICE_IDS).map((sid) => serviceIdToTypeId[sid]).filter(Boolean)
    );

    let assignmentsByKey = {};
    if (!canViewAllStaffWorkshops && candidateOrders.length) {
        assignmentsByKey = (await loadShiftInstructorsMap(startDate, now)).assignmentsByKey;
    }

    const scoped = scopeRawOrdersForRole(candidateOrders, {
        canViewAllStaffWorkshops, hasSketchSewingSkill, myEmployeeId, serviceIdToTypeId, tuftingTypeIds, assignmentsByKey,
    });

    return enrichOrdersIntoDashboardPayload(scoped, { typesMap, serviceIdToTypeId, canManageOrdersSystem });
});

/**
 * Pickups scheduled by customers for today (Israel date): who, which items,
 * when. Lightweight — only orders whose ready-notice is within the booking
 * window are scanned (appointments are an array, not queryable by date).
 */
export const getTodayPickups = webMethod(Permissions.SiteMember, async () => {
    await assertDashboardAccess();

    const todayKey = toDateKey(new Date());
    const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const orders = [];
    let result = await wixData.query('WorkshopOrders')
        .ge('pickupReadyNotifiedAt', since)
        .limit(200)
        .find(SA);
    orders.push(...(result.items || []));
    while (typeof result.hasNext === 'function' && result.hasNext()) {
        result = await result.next();
        orders.push(...(result.items || []));
    }

    const pickups = [];
    for (const order of orders) {
        if (order.cancelledAt) continue;
        const appts = Array.isArray(order.pickupAppointments) ? order.pickupAppointments : [];
        for (const a of appts) {
            if (!['pending', 'sent', 'active', 'collected'].includes(a.status)) continue;
            if (toDateKey(a.start) !== todayKey) continue;
            const items = (order.pickupItems || [])
                .filter((i) => i.state === 'ready' || (a.status === 'collected' && i.state === 'collected'))
                .map((i) => ({ label: i.label || i.key, state: i.state }));
            pickups.push({
                orderId: order._id,
                organizerName: order.organizerName || '',
                organizerPhone: order.organizerPhone || '',
                ecomOrderNumber: order.ecomOrderNumber || '',
                start: a.start,
                end: a.end,
                status: a.status,
                workshopName: a.workshopName || '',
                staffRecipient: a.staffRecipient || '',
                items,
            });
        }
    }
    pickups.sort((x, y) => new Date(x.start).getTime() - new Date(y.start).getTime());
    return { pickups, dateKey: todayKey };
});

/**
 * Issued PromoCoupons for the orders currently open in the side panel.
 * Called after the panel is already rendered — never part of the panel-open path.
 * Only status "issued" counts as available (redeemed/cancelled are omitted).
 */
export const getOrderPromoCouponTags = webMethod(Permissions.SiteMember, async (orderIds) => {
    await assertDashboardAccess();
    const ids = [...new Set((Array.isArray(orderIds) ? orderIds : []).map((id) => String(id || '').trim()).filter(Boolean))].slice(0, 80);
    if (!ids.length) return { coupons: {} };
    const byOrderId = await getPromoCouponsByOrderIds(ids);
    const coupons = {};
    for (const [orderId, row] of Object.entries(byOrderId)) {
        if (!row || String(row.status || '').toLowerCase() !== 'issued' || !row.code) continue;
        coupons[orderId] = { code: String(row.code) };
    }
    return { coupons };
});

/**
 * Manual re-print of the self check-in customer+staff receipts (see
 * checkin/checkinReceipts.js) — printer failures must never block check-in
 * itself, so this is how staff recover a failed/unconfirmed print from the
 * order dashboard without the customer having to check in again.
 */
export const reprintCheckinReceipts = webMethod(Permissions.SiteMember, async (orderId) => {
    await assertPermission('manageOrdersSystem');
    const cleanOrderId = String(orderId || '').trim();
    if (!cleanOrderId) return { success: false, reprinted: 0 };
    const result = await reprintCheckinReceiptsCore(cleanOrderId);
    return { success: true, ...result };
});