/**
 * Private events entered by hand on the Wix Bookings calendar look like regular
 * workshops. Matches them to their quote (same phone + same Israel day) so the
 * dashboard can tag them as a birthday / private event.
 */
import wixData from 'wix-data';
import { toDateKey } from 'backend/availabilityRules.js';
import { getPhoneLookupVariants, normalizeIsraeliPhone } from 'backend/orderUtils.js';

const SA = { suppressAuth: true };
const CALENDAR_IMPORT_TAG = 'נוסף ידנית מיומן Wix Bookings';
const PHONE_BATCH = 80;

const matchKey = (phone, date) => {
    const e164 = normalizeIsraeliPhone(phone);
    const day = date ? toDateKey(new Date(date)) : '';
    return e164 && day ? `${e164}|${day}` : '';
};

const isCalendarOrder = (order) => !order.cancelledAt && !!order.organizerPhone && !!order.workshopStart
    && String(order.internalNotes || '').includes(CALENDAR_IMPORT_TAG);

/** Returns { [orderId]: { quoteId, type, label, quoteNumber, staffIds } }. */
export async function loadEventTagsByOrderId(orders) {
    const calendarOrders = (orders || []).filter(isCalendarOrder);
    if (!calendarOrders.length) return {};
    try {
        // Queried by phone: some quotes store eventDate as text, so a date range would miss them.
        const phones = [...new Set(calendarOrders.flatMap((o) => getPhoneLookupVariants(o.organizerPhone)))];
        const quoteByKey = new Map();
        for (let i = 0; i < phones.length; i += PHONE_BATCH) {
            const res = await wixData.query('Quotes')
                .hasSome('customerPhone', phones.slice(i, i + PHONE_BATCH))
                .ne('status', 'cancelled')
                .limit(500)
                .find(SA);
            for (const quote of res.items) {
                const key = matchKey(quote.customerPhone, quote.eventDate);
                const current = quoteByKey.get(key);
                if (key && (!current || (quote.status === 'signed' && current.status !== 'signed'))) quoteByKey.set(key, quote);
            }
        }
        const tags = {};
        for (const order of calendarOrders) {
            const quote = quoteByKey.get(matchKey(order.organizerPhone, order.workshopStart));
            if (!quote) continue;
            const birthday = quote.eventType === 'birthday';
            tags[order._id] = {
                quoteId: quote._id,
                type: birthday ? 'quote-birthday' : 'quote-event',
                label: birthday ? 'יום הולדת' : 'אירוע פרטי',
                quoteNumber: quote.quoteNumber || '',
                staffIds: quote.assignedStaffIds || [],
            };
        }
        return tags;
    } catch (err) {
        console.error('[calendarOrderEvents] quote match failed:', err?.message || err);
        return {};
    }
}
