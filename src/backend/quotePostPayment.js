// After a quote payment is marked paid: calendar block + overlap alert (first payment), staff, customer email + WhatsApp. Never throws.
import wixData from 'wix-data';
import { writeQuoteLog, listQuoteLog } from 'backend/quoteLog.js';
import { blockQuoteCalendar, findWorkshopOverlaps, quoteWindow } from 'backend/quoteCalendar.js';
import { notifyManagers, quoteVars, sendQuotePaidEmail, sendQuotePaidManyChat } from 'backend/quoteNotify.js';
import { syncStaffNotifications } from 'backend/quoteStaffNotify.js';
import { onQuotePaidSketches } from 'backend/quoteSketches.js';

const SA = { suppressAuth: true, suppressHooks: true };
const SYSTEM = { type: 'system', name: 'מערכת', userId: '' };
const STAGE_LABELS = { deposit: 'מקדמה', full: 'תשלום מלא', balance: 'יתרה' };

async function blockAndCheck(quote) {
    const v = quoteVars(quote);
    const managerVars = { eventTime: v.eventTime, workshopName: v.workshopName, eventMode: v.eventMode, participants: v.participants };
    const res = await blockQuoteCalendar(quote);
    if (res.eventId) {
        quote = await wixData.update('Quotes', { ...quote, calendarEventId: res.eventId, calendarBlockedAt: new Date() }, SA);
        await writeQuoteLog(quote._id, 'calendar_blocked', { eventId: res.eventId, window: quoteWindow(quote) }, SYSTEM);
    } else {
        await writeQuoteLog(quote._id, 'calendar_block_failed', { error: res.error || '' }, SYSTEM);
        await notifyManagers('manager_quote_conflict', quote, { ...managerVars, overlapCount: '0', detail: 'חסימת היומן נכשלה – יש לחסום ידנית ביומן.' });
    }

    const overlaps = await findWorkshopOverlaps(quote);
    if (!overlaps.length) return quote;
    quote = await wixData.update('Quotes', { ...quote, conflicts: overlaps.map((o) => ({ key: o.key, summary: o.summary, title: o.title, start: o.start, end: o.end, booked: o.booked, remaining: o.remaining })) }, SA);
    await writeQuoteLog(quote._id, 'conflict_detected', { overlaps: overlaps.map((o) => o.summary) }, SYSTEM);
    const sent = await notifyManagers('manager_quote_conflict', quote, {
        ...managerVars,
        overlapCount: String(overlaps.length),
        detail: overlaps.map((o) => o.summary).join('\n'),
    });
    await writeQuoteLog(quote._id, 'conflict_alert_sent', { managers: sent }, SYSTEM);
    return quote;
}

async function notifyCustomerPaid(quote, row, channels) {
    const payment = { amount: row.amount, stageLabel: STAGE_LABELS[row.stage] || row.stage || '' };
    if (channels.email) {
        const email = await sendQuotePaidEmail(quote, payment);
        if (email.sent) await writeQuoteLog(quote._id, 'paid_email_sent', { stage: row.stage, amount: row.amount }, SYSTEM);
        else if (email.reason !== 'no-email') console.warn('[quotePostPayment] paid email not sent:', email.reason, email.error || '');
    }
    if (channels.whatsapp) {
        const wa = await sendQuotePaidManyChat(quote, payment);
        if (wa.sent) await writeQuoteLog(quote._id, 'paid_whatsapp_sent', { stage: row.stage, amount: row.amount }, SYSTEM);
    }
    await onQuotePaidSketches(quote, { whatsapp: !!channels.whatsapp, afterPaidMessage: !!channels.whatsapp });
}

/**
 * row = the QuotePayments row that just became paid. Call after recomputePaymentState.
 * opts.customer = { email, whatsapp } limits the customer confirmation (default: both).
 */
export async function onQuotePaid(quoteId, row = {}, opts = {}) {
    try {
        let quote = await wixData.get('Quotes', quoteId, SA);
        if (!quote || quote.status === 'cancelled') return;
        if (!quote.calendarEventId && !opts.skipCalendar) quote = await blockAndCheck(quote);
        quote = await syncStaffNotifications(quote);
        await notifyCustomerPaid(quote, row, { email: true, whatsapp: true, ...(opts.customer || {}) });
    } catch (err) {
        console.error('[quotePostPayment] failed:', quoteId, err?.message || err);
    }
}

/** Net terms without a deposit: signing confirms the event (calendar, staff, sketches). Never throws. */
export async function onNetTermsSigned(quoteId) {
    try {
        let quote = await wixData.get('Quotes', quoteId, SA);
        if (!quote || quote.status !== 'signed' || quote.selectedPaymentPlan !== 'net') return;
        if (!quote.calendarEventId) quote = await blockAndCheck(quote);
        quote = await syncStaffNotifications(quote);
        await onQuotePaidSketches(quote, { whatsapp: true });
    } catch (err) {
        console.error('[quotePostPayment] net-terms confirmation failed:', quoteId, err?.message || err);
    }
}

/** Customer signs a quote an admin already marked paid: staff assignment + the confirmation the admin chose. Never throws. */
export async function onSignedAfterManualPayment(quoteId) {
    try {
        const quote = await wixData.get('Quotes', quoteId, SA);
        if (!quote || quote.status !== 'signed' || quote.paymentStatus !== 'paid_full') return;
        const log = await listQuoteLog(quoteId, 100);
        const manual = log.find((l) => l.action === 'manual_paid');
        let current = quote;
        if (!current.calendarEventId && manual?.details?.calendarNow === false) current = await blockAndCheck(current); // admin chose "calendar after signing"
        const synced = await syncStaffNotifications(current);
        const channels = { email: !!manual?.details?.notifyEmail, whatsapp: !!manual?.details?.notifyWhatsapp };
        if (!channels.email && !channels.whatsapp) return;
        await notifyCustomerPaid(synced, { amount: manual?.details?.amount ?? quote.totalAmount, stage: manual?.details?.stage || 'full' }, channels);
    } catch (err) {
        console.error('[quotePostPayment] after-sign confirmation failed:', quoteId, err?.message || err);
    }
}
