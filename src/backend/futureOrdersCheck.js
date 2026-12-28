/**
 * Hourly gap check between the Wix Bookings calendar and WorkshopOrders.
 * Future workshops only. Adds missing orders; never cancels or deletes one —
 * a cancelled booking with an active order is only flagged for a person.
 */
import wixData from 'wix-data';
import { ALL_CANDLES_SERVICE_IDS, WORKSHOP_SERVICE_IDS } from 'backend/workshopServiceIds.js';
import {
    appendSyncLog,
    bookingIdOf,
    bookingStatus,
    importCalendarBooking,
    isCancelledBooking,
    queryExtended,
    unwrapExtended,
} from 'backend/calendarBookingImport.js';

const SA = { suppressAuth: true, suppressHooks: true };
const HORIZON_MS = 365 * 24 * 60 * 60 * 1000;
const MIN_BOOKING_AGE_MS = 10 * 60 * 1000; // leave new bookings to the live event
const MAX_IMPORTS_PER_RUN = 10;
const ID_BATCH = 50;
const AUTO_USER = 'מערכת (תהליך אוטומטי)';
const CANCEL_FLAG = '⚠️ בוטל ביומן Wix Bookings — לבדיקה. ההזמנה לא בוטלה אוטומטית';

const SERVICE_IDS = [...new Set([...Object.values(WORKSHOP_SERVICE_IDS).flat(), ...ALL_CANDLES_SERVICE_IDS])];

async function loadFutureBookings(now) {
    // Wix accepts one operator per field, so the date range needs $and.
    return queryExtended({
        'bookedEntity.item.slot.serviceId': { $in: SERVICE_IDS },
        $and: [
            { startDate: { $gte: now.toISOString() } },
            { startDate: { $lte: new Date(now.getTime() + HORIZON_MS).toISOString() } },
        ],
    }, { withEcomOrder: true });
}

/** Throws on a failed query, so a lookup error is never read as "missing". */
async function loadOrdersByBookingId(bookingIds) {
    const byBookingId = new Map();
    for (let i = 0; i < bookingIds.length; i += ID_BATCH) {
        const result = await wixData.query('WorkshopOrders')
            .hasSome('bookingIds', bookingIds.slice(i, i + ID_BATCH))
            .limit(1000)
            .find(SA);
        for (const order of result.items) {
            for (const id of [].concat(order.bookingIds || [])) byBookingId.set(id, order);
        }
    }
    return byBookingId;
}

function isOldEnough(booking, now) {
    const created = new Date(booking._createdDate || booking.createdDate || 0).getTime();
    return !(now.getTime() - created < MIN_BOOKING_AGE_MS);
}

async function flagCancelled(order) {
    if (order.cancelledAt || order.status !== 'paid') return false;
    if ((order.actionLog || []).some((entry) => entry?.action === CANCEL_FLAG)) return false;
    const internalNotes = [CANCEL_FLAG, order.internalNotes].filter(Boolean).join('\n');
    await appendSyncLog({ ...order, internalNotes }, CANCEL_FLAG, AUTO_USER);
    return true;
}

export async function fillMissingFutureOrders(now = new Date()) {
    const entries = (await loadFutureBookings(now))
        .map(unwrapExtended)
        .filter(({ booking }) => bookingIdOf(booking));
    const ordersByBookingId = await loadOrdersByBookingId(entries.map(({ booking }) => bookingIdOf(booking)));
    const confirmedIds = new Set(entries
        .filter(({ booking }) => bookingStatus(booking) === 'CONFIRMED')
        .map(({ booking }) => bookingIdOf(booking)));

    const report = { scanned: entries.length, missing: 0, added: 0, flagged: 0, failed: 0 };
    for (const { booking, extended } of entries) {
        const id = bookingIdOf(booking);
        const order = ordersByBookingId.get(id);
        try {
            if (confirmedIds.has(id) && !order && isOldEnough(booking, now)) {
                report.missing++;
                if (report.missing > MAX_IMPORTS_PER_RUN) continue;
                const result = await importCalendarBooking(booking, extended, { auto: true });
                if (result?.imported || result?.reason === 'attached_existing') report.added++;
            } else if (order && isCancelledBooking(booking)
                && ![].concat(order.bookingIds || []).some((other) => confirmedIds.has(other))) {
                if (await flagCancelled(order)) report.flagged++;
            }
        } catch (err) {
            report.failed++;
            console.error('[futureOrdersCheck] booking failed:', id, err?.message || err);
        }
    }

    if (report.missing || report.flagged || report.failed) {
        console.warn('[futureOrdersCheck]', JSON.stringify(report));
    }
    return report;
}
