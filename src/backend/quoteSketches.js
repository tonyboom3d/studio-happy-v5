// Quote → sketches / ceramic photos. A paid quote for a tufting or ceramics workshop gets a "shadow"
// WorkshopOrders row (_id = quote-<quoteId>, status 'quote') so the existing sketch-selection,
// dashboard sketch tools and ceramic-photo tools work unchanged. Never throws from the send helpers.
import wixData from 'wix-data';
import { randomBytes } from 'crypto';
import { WORKSHOP_SERVICE_IDS } from 'backend/workshopServiceIds.js';
import { TUFTING_SERVICE_IDS } from 'backend/sketchEditingPolicy.js';
import { quoteWindow } from 'backend/quoteCalendar.js';
import { quoteVars, manyChatVars } from 'backend/quoteNotify.js';
import { sendEmployeeTemplateMessage } from 'backend/employeeTemplates.js';
import { writeQuoteLog, listQuoteLog } from 'backend/quoteLog.js';

const SA = { suppressAuth: true, suppressHooks: true };
const SAC = { suppressAuth: true, consistentRead: true };
const SYSTEM = { type: 'system', name: 'מערכת', userId: '' };
const SITE_ORIGIN = 'https://www.studiohappy.art';
const HOUR = 3600 * 1000;
const AFTER_PAID_SEND_DELAY_MS = 4000; // lets the "paid" ManyChat flow render before the shared fields are overwritten

export const QUOTE_SKETCH_ACTION_KEY = 'customer_quote_sketch_link';

export const quoteOrderId = (quoteId) => `quote-${quoteId}`;
export const isQuoteOrderId = (id) => String(id || '').startsWith('quote-');
export const quoteIdFromOrderId = (orderId) => String(orderId || '').replace(/^quote-/, '');

/** Same ?admin= (phone OTP) entry the regular tufting order confirmation uses. */
export const sketchLinkFor = (orderId) => `${SITE_ORIGIN}/user-selections?admin=${encodeURIComponent(orderId)}`;

/** 'tufting' (sketch selection) | 'ceramics' (photos of the pieces) | null (candles, charms, jewelry, birthday-only...). Tufting wins if both. */
export function quoteAttachKind(quote) {
    const text = String(quote?.requestedWorkshop || '');
    if (/טאפטינג|טפטינג|טופטינג|tuft/i.test(text)) return 'tufting';
    if (/קרמיק|ceramic/i.test(text)) return 'ceramics';
    return null;
}

export const QUOTE_RUG_SIZES = ['35x35', '60x60', '90x90'];

/** Rug size chosen on a tufting quote, '' otherwise. */
export const quoteRugSize = (quote) => (quoteAttachKind(quote) === 'tufting' && QUOTE_RUG_SIZES.includes(quote?.rugSize) ? quote.rugSize : '');

/** Mirrors the quote's rug size onto an existing shadow order. */
export async function syncQuoteRugSize(quote) {
    const order = await wixData.get('WorkshopOrders', quoteOrderId(quote._id), SAC).catch(() => null);
    if (!order) return;
    await wixData.update('WorkshopOrders', { ...order, quoteRugSize: quoteRugSize(quote) }, SA);
}

/** "2026-12-21T17:00:00" (Asia/Jerusalem wall clock) → Date. */
function israelLocalToDate(localIso) {
    const [datePart, timePart] = String(localIso).split('T');
    const [y, m, d] = datePart.split('-').map(Number);
    const [hh, mm, ss] = timePart.split(':').map(Number);
    const guess = Date.UTC(y, m - 1, d, hh, mm || 0, ss || 0);
    const parts = new Intl.DateTimeFormat('en-US', {
        timeZone: 'Asia/Jerusalem', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit',
        hour: '2-digit', minute: '2-digit', second: '2-digit',
    }).formatToParts(new Date(guess));
    const get = (t) => Number(parts.find((p) => p.type === t)?.value);
    const shown = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second'));
    return new Date(guess - (shown - guess));
}

function buildShadowOrder(quote, kind) {
    const w = quoteWindow(quote);
    const start = w ? israelLocalToDate(w.start) : (quote.eventDate ? new Date(quote.eventDate) : null);
    if (!start || Number.isNaN(start.getTime())) return null;
    const end = w ? israelLocalToDate(w.end) : null;
    const kids = Number(quote.participants) || 0;
    const adults = Number(quote.adults) || 0;
    const now = new Date();
    const id = quoteOrderId(quote._id);
    const tufting = kind === 'tufting';
    const record = {
        _id: id,
        orderToken: randomBytes(32).toString('base64url'),
        serviceId: tufting ? TUFTING_SERVICE_IDS.weekday : WORKSHOP_SERVICE_IDS.ceramics[0],
        workshopType: kind,
        workshopStart: start,
        workshopEnd: end,
        adults: kids + adults,
        children: 0, // no "parent + child" rugs in a private event
        rugCount: Math.max(1, kids || adults),
        quoteRugSize: quoteRugSize(quote),
        basePrice: 0,
        paidTotal: 0,
        organizerName: quote.customerName || '',
        organizerEmail: quote.customerEmail || '',
        organizerPhone: quote.customerPhone || '',
        selectedProducts: [],
        customerNotes: '',
        internalNotes: `נוצר אוטומטית מהצעת מחיר #${quote.quoteNumber ?? ''}`,
        status: 'quote', // keeps it out of every status==='paid' flow (calendar, reminders, scheduling, hooks)
        ecomOrderId: id, // non-empty marker: excluded from the "no ecom order yet" buyer-info reconciliation
        orderUrl: sketchLinkFor(id),
        actionLog: [{ timestamp: now.toISOString(), user: 'מערכת', action: `נוצר מהצעת מחיר #${quote.quoteNumber ?? ''}` }],
    };
    if (tufting) {
        // Private events book far less in advance than the public 6-day policy assumes — keep selection open until ~48h before.
        record.sketchUploadOverrideUntil = new Date(Math.min(start.getTime(), Math.max(start.getTime() - 48 * HOUR, now.getTime() + 24 * HOUR)));
    }
    return record;
}

/** Idempotent. Returns the shadow WorkshopOrders row, or null when the quote has no sketch/photo workshop. */
export async function ensureQuoteWorkshopOrder(quote) {
    const kind = quoteAttachKind(quote);
    if (!kind || !quote?._id) return null;
    const id = quoteOrderId(quote._id);
    const existing = await wixData.get('WorkshopOrders', id, SAC).catch(() => null);
    if (existing) return existing;
    const record = buildShadowOrder(quote, kind);
    if (!record) return null;
    try {
        return await wixData.insert('WorkshopOrders', record, SA);
    } catch (err) {
        const raced = await wixData.get('WorkshopOrders', id, SAC).catch(() => null);
        if (raced) return raced;
        console.error('[quoteSketches] shadow order insert failed:', quote._id, err?.message || err);
        return null;
    }
}

/** { [quoteId]: shadowOrder } for the given quotes (creates the missing rows). */
export async function loadQuoteWorkshopOrders(quotes) {
    const withKind = (quotes || []).filter((q) => quoteAttachKind(q));
    if (!withKind.length) return {};
    const found = await wixData.query('WorkshopOrders').hasSome('_id', withKind.map((q) => quoteOrderId(q._id))).limit(1000).find(SAC);
    const byId = new Map((found.items || []).map((o) => [o._id, o]));
    const out = {};
    for (const q of withKind) {
        const order = byId.get(quoteOrderId(q._id)) || await ensureQuoteWorkshopOrder(q);
        if (order) out[q._id] = order;
    }
    return out;
}

/**
 * Sends the sketch-selection WhatsApp (action_key customer_quote_sketch_link, audience customer).
 * Vars: customerName, workshopName, eventDate, eventTime, itemCount, sketchLink, sketchOrderId.
 */
export async function sendQuoteSketchLink(quote) {
    try {
        if (quoteAttachKind(quote) !== 'tufting') return { sent: false, reason: 'not-tufting' };
        if (!quote.customerPhone) return { sent: false, reason: 'no-phone' };
        const order = await ensureQuoteWorkshopOrder(quote);
        if (!order) return { sent: false, reason: 'no-order' };
        const v = quoteVars(quote);
        const vars = manyChatVars({
            customerName: v.customerName,
            workshopName: v.workshopName,
            eventDate: v.eventDate,
            eventTime: v.eventTime,
            itemCount: order.rugCount,
            sketchLink: sketchLinkFor(order._id),
            sketchOrderId: order._id,
        });
        const sent = await sendEmployeeTemplateMessage(QUOTE_SKETCH_ACTION_KEY, quote.customerPhone, vars, 'customer');
        return { sent, orderId: order._id, reason: sent ? '' : 'send-failed' };
    } catch (err) {
        console.error('[quoteSketches] send failed:', quote?._id, err?.message || err);
        return { sent: false, reason: 'error', error: err?.message || String(err) };
    }
}

/** After a quote payment: prepares the shadow order and sends the link once per quote (whatsapp=false → prepare only). */
export async function onQuotePaidSketches(quote, { whatsapp = true, afterPaidMessage = false } = {}) {
    try {
        if (!quoteAttachKind(quote)) return;
        await ensureQuoteWorkshopOrder(quote);
        if (!whatsapp || quoteAttachKind(quote) !== 'tufting') return;
        const log = await listQuoteLog(quote._id, 200);
        if (log.some((l) => l.action === 'sketch_link_sent')) return;
        if (afterPaidMessage) await new Promise((resolve) => setTimeout(resolve, AFTER_PAID_SEND_DELAY_MS));
        const res = await sendQuoteSketchLink(quote);
        if (res.sent) await writeQuoteLog(quote._id, 'sketch_link_sent', { orderId: res.orderId, auto: true }, SYSTEM);
        else await writeQuoteLog(quote._id, 'sketch_link_failed', { reason: res.reason || '', error: res.error || '' }, SYSTEM);
    } catch (err) {
        console.error('[quoteSketches] onQuotePaidSketches failed:', quote?._id, err?.message || err);
    }
}
