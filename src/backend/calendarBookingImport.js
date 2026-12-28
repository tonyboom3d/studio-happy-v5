/**
 * Imports Wix Bookings calendar bookings that have no WorkshopOrders CMS row
 * (manual add from the Bookings calendar) into the order-management system.
 */

import wixData from 'wix-data';
import { auth } from '@wix/essentials';
import { extendedBookings } from '@wix/bookings';
import { computeSketchEditingDeadline } from 'backend/sketchEditingPolicy.js';
import { serviceIdToWorkshopType } from 'backend/workshopServiceIds.js';
import { formatIsraeliPhoneLocal, getPhoneLookupVariants } from 'backend/orderUtils.js';
import { buildOrderViewUrl } from 'backend/orderLookupService.js';
import {
    loadWorkshopTypeMap,
    processBookingPaid,
    publishSchedulingUpdate,
    canonicalSessionKey,
    ASSIGNMENT_STATUS,
} from 'backend/schedulingEngine.js';
import { toDateKey, DEFAULT_WORK_TYPE } from 'backend/availabilityRules.js';
import { cancelPromoCouponsForOrder, reschedulePromoCouponsForOrder } from 'backend/promoCouponService.js';

const SA = { suppressAuth: true, suppressHooks: true };
const elevatedQueryExtendedBookings = auth.elevate(extendedBookings.queryExtendedBookings);
const IMPORT_TAG = 'נוסף ידנית מיומן Wix Bookings';
const MATCH_TOLERANCE_MS = 5 * 60 * 1000;
const EVENT_RETRY_MS = 2500;

function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
}

function generateToken() {
    const chars = 'abcdef0123456789';
    let token = '';
    for (let i = 0; i < 32; i++) token += chars[Math.floor(Math.random() * chars.length)];
    return token;
}

function bookingSlot(booking) {
    return booking?.bookedEntity?.slot || booking?.bookedEntity?.item?.slot || {};
}

function bookingIdOf(booking) {
    return booking?._id || booking?.id || null;
}

function extractServiceId(booking) {
    const slot = bookingSlot(booking);
    return slot.serviceId
        || booking?.bookedEntity?.item?.schedule?.serviceId
        || booking?.bookedEntity?.serviceId
        || null;
}

function extractStart(booking) {
    const slot = bookingSlot(booking);
    const raw = booking?.startDate || slot.startDate || null;
    const d = raw ? new Date(raw) : null;
    return d && !Number.isNaN(d.getTime()) ? d : null;
}

function extractEnd(booking) {
    const slot = bookingSlot(booking);
    const raw = booking?.endDate || slot.endDate || null;
    const d = raw ? new Date(raw) : null;
    return d && !Number.isNaN(d.getTime()) ? d : null;
}

function extractStaff(booking) {
    const slot = bookingSlot(booking);
    const resource = slot.resource || {};
    const staffId = resource._id || resource.id || null;
    return {
        staffId,
        staffName: resource.name || '',
    };
}

function contactName(booking) {
    const c = booking?.contactDetails || {};
    return `${c.firstName || ''} ${c.lastName || ''}`.trim() || 'לקוח';
}

function contactPhone(booking) {
    const raw = booking?.contactDetails?.phone || '';
    return formatIsraeliPhoneLocal(raw) || raw;
}

function choiceLabel(serviceChoice) {
    return (serviceChoice?.choices || [])
        .map((c) => String(c?.custom || c?.name || '').trim())
        .filter(Boolean)
        .join(' ');
}

// Candles, site checkout: 'יחיד' = adult, 'ילד' / 'תוספת ילד' = one child each.
// Candles, added by staff on the calendar: 'ילד' = a full parent+child ticket.
function countCandleParticipants(choices, isCalendarOrder) {
    if (isCalendarOrder) {
        let soloAdults = 0;
        let pairs = 0;
        let extraChildren = 0;
        for (const sc of choices) {
            const n = Math.max(0, Number(sc?.numberOfParticipants) || 0);
            const label = choiceLabel(sc);
            if (label.includes('תוספת ילד')) extraChildren += n;
            else if (label.includes('ילד')) pairs += n;
            else soloAdults += n;
        }
        return { adults: soloAdults + pairs, children: pairs + extraChildren, pairs, soloAdults };
    }
    let adults = 0;
    let children = 0;
    let firstChildren = 0;
    for (const sc of choices) {
        const n = Math.max(0, Number(sc?.numberOfParticipants) || 0);
        const label = choiceLabel(sc);
        if (label.includes('ילד')) {
            children += n;
            if (!label.includes('תוספת ילד')) firstChildren += n;
        } else {
            adults += n;
        }
    }
    const pairs = Math.min(adults, firstChildren);
    return { adults, children, pairs, soloAdults: adults - pairs };
}

function countParticipants(booking, workshopType, isCalendarOrder) {
    const choices = booking?.participantsChoices?.serviceChoices || [];
    let adults = 0;
    let children = 0;
    let pairs = 0;
    let soloAdults = 0;
    if (workshopType === 'candles' && choices.length) {
        const counts = countCandleParticipants(choices, isCalendarOrder);
        if (counts.adults + counts.children > 0) return counts;
    }
    if (choices.length) {
        for (const sc of choices) {
            const n = Math.max(0, Number(sc?.numberOfParticipants) || 0);
            const label = choiceLabel(sc);
            if (label.includes('תוספת ילד')) {
                children += n;
            } else if (label.includes('הורה וילד') || label.includes('וילד')) {
                adults += n;
                children += n;
                pairs += n;
            } else {
                adults += n;
                soloAdults += n;
            }
        }
    }
    if (adults + children === 0) {
        adults = Math.max(1, Number(booking?.totalParticipants) || 1);
        soloAdults = adults;
    }
    return { adults, children, pairs, soloAdults };
}

function rugCountFor(workshopType, counts) {
    if (workshopType === 'ceramics') return Math.max(1, counts.soloAdults + counts.pairs);
    if (workshopType === 'candles') return Math.max(1, counts.soloAdults + counts.children);
    return Math.max(1, counts.adults || counts.children);
}

function ecomTotals(extended) {
    const order = extended?.order || null;
    if (!order) return { ecomOrderId: null, ecomOrderNumber: null, paidTotal: 0, paidDiscount: 0, couponCode: null, couponName: null };
    const totals = order.priceSummary || order.totals || {};
    const totalAmount = totals.total?.amount != null ? parseFloat(totals.total.amount) : (Number(totals.total) || 0);
    const discountAmount = totals.discount?.amount != null ? parseFloat(totals.discount.amount) : (Number(totals.discount) || 0);
    const coupon = order.appliedDiscounts?.find((d) => d.coupon)?.coupon || null;
    return {
        ecomOrderId: order._id || order.id || null,
        ecomOrderNumber: order.number || null,
        paidTotal: Number.isFinite(totalAmount) ? totalAmount : 0,
        paidDiscount: Number.isFinite(discountAmount) ? discountAmount : 0,
        couponCode: coupon?.code || null,
        couponName: coupon?.name || null,
    };
}

function unwrapExtended(entry) {
    if (!entry) return { booking: null, extended: null };
    if (entry.booking) return { booking: entry.booking, extended: entry };
    if (entry._id || entry.id) return { booking: entry, extended: { booking: entry } };
    return { booking: null, extended: null };
}

async function queryExtended(filter, options) {
    const all = [];
    let cursor = null;
    do {
        const response = await elevatedQueryExtendedBookings({
            ...(cursor ? {} : { filter }),
            cursorPaging: { limit: 100, cursor },
        }, options || {});
        all.push(...(response?.extendedBookings || []));
        cursor = response?.pagingMetadata?.cursors?.next || null;
    } while (cursor);
    return all;
}

async function fetchExtendedBooking(bookingId) {
    if (!bookingId) return null;
    const attempts = [
        { 'booking.id': bookingId },
        { id: bookingId },
    ];
    for (const filter of attempts) {
        try {
            const rows = await queryExtended(filter, { withEcomOrder: true });
            const hit = rows.map(unwrapExtended).find((r) => bookingIdOf(r.booking) === bookingId);
            if (hit?.booking) return hit;
        } catch (err) {
            console.warn('[calendarBookingImport] fetch booking failed:', err?.message || err);
        }
    }
    return null;
}

async function findOrderByBookingId(bookingId) {
    if (!bookingId) return null;
    try {
        const byArray = await wixData.query('WorkshopOrders')
            .hasSome('bookingIds', [bookingId])
            .limit(1)
            .find(SA);
        if (byArray.items.length) return byArray.items[0];
    } catch (err) {
        console.warn('[calendarBookingImport] bookingIds query failed:', err?.message || err);
    }
    try {
        const recent = await wixData.query('WorkshopOrders')
            .descending('_createdDate')
            .limit(100)
            .find(SA);
        return recent.items.find((item) => {
            const ids = item.bookingIds;
            if (Array.isArray(ids)) return ids.includes(bookingId);
            if (typeof ids === 'string') return ids === bookingId || ids.includes(bookingId);
            return false;
        }) || null;
    } catch (_) {
        return null;
    }
}

async function findRecentOrderWithoutBooking(booking) {
    const phone = contactPhone(booking);
    const start = extractStart(booking);
    const sessionId = bookingSlot(booking).sessionId || bookingSlot(booking).eventId || null;
    if (!phone || !start) return null;

    const variants = getPhoneLookupVariants(phone);
    const seen = new Map();
    for (const variant of variants) {
        try {
            const result = await wixData.query('WorkshopOrders')
                .eq('organizerPhone', variant)
                .descending('_createdDate')
                .limit(20)
                .find(SA);
            for (const item of result.items || []) seen.set(item._id, item);
        } catch (_) { /* try next variant */ }
    }

    const startMs = start.getTime();
    for (const order of seen.values()) {
        const ids = Array.isArray(order.bookingIds) ? order.bookingIds : [];
        if (ids.length) continue;
        const sameSession = sessionId && order.sessionId && order.sessionId === sessionId;
        const orderStart = order.workshopStart ? new Date(order.workshopStart).getTime() : NaN;
        const sameTime = Number.isFinite(orderStart) && Math.abs(orderStart - startMs) <= MATCH_TOLERANCE_MS;
        if (sameSession || sameTime) return order;
    }
    return null;
}

async function attachBookingId(order, bookingId) {
    const ids = Array.isArray(order.bookingIds) ? [...order.bookingIds] : [];
    if (ids.includes(bookingId)) return order;
    ids.push(bookingId);
    return wixData.update('WorkshopOrders', { ...order, bookingIds: ids }, SA);
}

async function resolveStaffRole(staffId) {
    if (!staffId) return null;
    const result = await wixData.query('Dashboard_Roles')
        .eq('connectedStaff', staffId)
        .limit(1)
        .find(SA)
        .catch(() => ({ items: [] }));
    return result.items?.[0] || null;
}

async function staffDisplayName(staffId, fallback) {
    if (fallback) return fallback;
    if (!staffId) return '';
    try {
        const staff = await wixData.get('Bookings/Staff', staffId, SA);
        return staff?.name || '';
    } catch (_) {
        return '';
    }
}

async function assignCalendarStaff({ staffId, workshopStart, serviceId }) {
    if (!staffId || !workshopStart) return null;
    const role = await resolveStaffRole(staffId);
    if (!role?._id || role.active === false) return role;

    const { typesById, serviceIdToTypeId } = await loadWorkshopTypeMap();
    const workshopTypeId = serviceIdToTypeId[serviceId];
    if (!workshopTypeId) return role;

    const dateKey = toDateKey(workshopStart);
    if (!dateKey) return role;
    const sessionStart = canonicalSessionKey(workshopStart);

    const existing = await wixData.query('ShiftAssignments')
        .eq('dateKey', dateKey)
        .eq('workshopTypeId', workshopTypeId)
        .eq('employeeId', role._id)
        .ne('status', ASSIGNMENT_STATUS.CANCELLED)
        .limit(50)
        .find(SA)
        .catch(() => ({ items: [] }));

    const already = (existing.items || []).some((row) => {
        const key = canonicalSessionKey(row.sessionStart);
        return !key || key === sessionStart;
    });
    if (already) return { role, assigned: false };

    await wixData.insert('ShiftAssignments', {
        dateKey,
        date: new Date(`${dateKey}T12:00:00Z`),
        monthKey: dateKey.slice(0, 7),
        workshopTypeId,
        workshopName: typesById[workshopTypeId]?.name || 'סדנה',
        employeeId: role._id,
        status: ASSIGNMENT_STATUS.APPROVED,
        source: 'MANUAL',
        workType: DEFAULT_WORK_TYPE,
        sessionStart,
        notes: 'שובץ מיומן Wix Bookings',
    }, SA);

    await publishSchedulingUpdate('calendar-booking-staff', { dateKey, employeeId: role._id }).catch(() => {});
    return { role, assigned: true };
}

function isImportableBooking(booking) {
    if (!bookingIdOf(booking) || booking?.demo) return false;
    const status = String(booking?.status || '').toUpperCase();
    if (status !== 'CONFIRMED') return false;
    const serviceId = extractServiceId(booking);
    return !!serviceIdToWorkshopType(serviceId);
}

/**
 * Creates a paid WorkshopOrders row from a confirmed calendar booking.
 * No-ops when the booking already belongs to a CMS order.
 */
export async function importCalendarBooking(bookingInput, extendedInput) {
    let booking = bookingInput?.booking || bookingInput;
    let extended = extendedInput || (bookingInput?.booking ? bookingInput : null);
    const id = bookingIdOf(booking);
    if (!id) return { imported: false, reason: 'no_id' };

    const existing = await findOrderByBookingId(id);
    if (existing) {
        const synced = await syncCalendarBookingToOrder(booking, extended);
        return { imported: false, reason: 'already_linked', orderId: existing._id, updated: !!synced?.updated };
    }

    if (!booking?.contactDetails || !extractServiceId(booking) || booking.totalParticipants == null) {
        const fetched = await fetchExtendedBooking(id);
        if (fetched?.booking) {
            booking = { ...booking, ...fetched.booking };
            extended = fetched.extended || extended;
        }
    }

    if (!isImportableBooking(booking)) return { imported: false, reason: 'not_importable' };

    const pendingMatch = await findRecentOrderWithoutBooking(booking);
    if (pendingMatch) {
        await attachBookingId(pendingMatch, id);
        return { imported: false, reason: 'attached_existing', orderId: pendingMatch._id };
    }

    const raced = await findOrderByBookingId(id);
    if (raced) return { imported: false, reason: 'already_linked', orderId: raced._id };

    const serviceId = extractServiceId(booking);
    const workshopType = serviceIdToWorkshopType(serviceId);
    const workshopStart = extractStart(booking);
    if (!workshopStart) return { imported: false, reason: 'no_start' };

    const slot = bookingSlot(booking);
    const counts = countParticipants(booking, workshopType, true);
    const { staffId, staffName: resourceName } = extractStaff(booking);
    const staffName = await staffDisplayName(staffId, resourceName);
    const pay = ecomTotals(extended);
    const paymentStatus = booking.paymentStatus || '';
    const unpaid = paymentStatus === 'NOT_PAID' || paymentStatus === 'UNDEFINED' || !paymentStatus;
    const now = new Date();
    const phone = contactPhone(booking);
    const notes = [
        IMPORT_TAG,
        staffName ? `עובד/ת: ${staffName}` : null,
        unpaid ? 'סטטוס תשלום ביומן: טרם שולם' : (paymentStatus ? `סטטוס תשלום ביומן: ${paymentStatus}` : null),
    ].filter(Boolean).join('\n');

    const inserted = await wixData.insert('WorkshopOrders', {
        orderToken: generateToken(),
        bookingIds: [id],
        serviceId,
        sessionId: slot.sessionId || slot.eventId || null,
        workshopStart,
        workshopEnd: extractEnd(booking),
        workshopType,
        adults: counts.adults,
        children: counts.children,
        rugCount: rugCountFor(workshopType, counts),
        extraCandleCount: 0,
        basePrice: pay.paidTotal || 0,
        paidTotal: pay.paidTotal || 0,
        paidDiscount: pay.paidDiscount || 0,
        couponCode: pay.couponCode,
        couponName: pay.couponName,
        ecomOrderId: pay.ecomOrderId,
        ecomOrderNumber: pay.ecomOrderNumber,
        organizerName: contactName(booking),
        organizerEmail: booking?.contactDetails?.email || '',
        organizerPhone: phone,
        selectedProducts: [],
        customerNotes: '',
        internalNotes: notes,
        status: 'paid',
        manualOrder: true,
        deadlineAt: computeSketchEditingDeadline(workshopStart, now).deadline,
        showPriceToParticipants: false,
        notifyOnSelection: false,
        selectionMode: null,
        actionLog: [{
            timestamp: now.toISOString(),
            user: 'מערכת (Wix Bookings)',
            action: staffName
                ? `ההזמנה נוספה מיומן Wix Bookings עם העובד/ת ${staffName}`
                : 'ההזמנה נוספה מיומן Wix Bookings',
        }],
    }, SA);

    const orderUrl = buildOrderViewUrl({ source: 'cms', id: inserted._id });
    const saved = await wixData.update('WorkshopOrders', { ...inserted, orderUrl }, SA);

    const linked = await wixData.query('WorkshopOrders')
        .hasSome('bookingIds', [id])
        .limit(10)
        .find(SA)
        .catch(() => ({ items: [saved] }));
    const linkedItems = [...(linked.items || [])].sort((a, b) => new Date(a._createdDate) - new Date(b._createdDate));
    if (linkedItems.length > 1) {
        const keeper = linkedItems[0];
        for (const row of linkedItems.slice(1)) {
            await wixData.remove('WorkshopOrders', row._id, SA).catch(() => {});
        }
        if (keeper._id !== saved._id) {
            return { imported: false, reason: 'already_linked', orderId: keeper._id };
        }
    }

    await assignCalendarStaff({ staffId, workshopStart, serviceId }).catch((err) => {
        console.error('[calendarBookingImport] staff assign failed:', err?.message || err);
    });
    await processBookingPaid(saved).catch((err) => {
        console.error('[calendarBookingImport] processBookingPaid failed:', err?.message || err);
    });

    return { imported: true, orderId: saved._id, staffName };
}

export async function importCalendarBookingFromEvent(event) {
    const booking = event?.entity
        || event?.data?.booking
        || event?.booking
        || null;
    const id = bookingIdOf(booking);
    if (!id) return { imported: false, reason: 'no_id' };

    const first = await findOrderByBookingId(id);
    if (first) {
        const fetched = await fetchExtendedBooking(id);
        return syncCalendarBookingToOrder(fetched?.booking || booking, fetched?.extended || null);
    }

    await sleep(EVENT_RETRY_MS);

    const second = await findOrderByBookingId(id);
    const fetched = await fetchExtendedBooking(id);
    if (second) return syncCalendarBookingToOrder(fetched?.booking || booking, fetched?.extended || null);

    return importCalendarBooking(fetched?.booking || booking, fetched?.extended || null);
}

function bookingStatus(booking) {
    return String(booking?.status || '').toUpperCase();
}

function isCancelledBooking(booking) {
    const status = bookingStatus(booking);
    return status === 'CANCELED' || status === 'CANCELLED' || status === 'DECLINED';
}

async function appendSyncLog(order, action) {
    const actionLog = [{
        timestamp: new Date().toISOString(),
        user: 'מערכת (Wix Bookings)',
        action,
    }, ...(order.actionLog || [])].slice(0, 200);
    return wixData.update('WorkshopOrders', { ...order, actionLog }, SA);
}

async function markOrderCancelledFromBooking(order) {
    if (order.cancelledAt) return { updated: false, orderId: order._id };
    const cancelledAt = new Date();
    const updatedOrder = await wixData.update('WorkshopOrders', { ...order, cancelledAt }, SA);
    await appendSyncLog(updatedOrder, 'ההזמנה בוטלה דרך Wix Bookings');
    if (order.workshopType === 'tufting') {
        cancelPromoCouponsForOrder(order._id, 'tufting_cancelled').catch((err) => {
            console.error('[calendarBookingImport] cancelPromoCouponsForOrder failed:', err?.message || err);
        });
    }
    const [participants, sketches] = await Promise.all([
        wixData.query('WorkshopParticipants').eq('orderId', order._id).find(SA),
        wixData.query('SketchSelections').eq('orderId', order._id).find(SA),
    ]);
    await Promise.all([
        ...participants.items.map((p) => wixData.update('WorkshopParticipants', { ...p, cancelledAt }, SA)),
        ...sketches.items.map((s) => wixData.update('SketchSelections', { ...s, cancelledAt }, SA)),
    ]);
    return { updated: true, orderId: order._id, cancelled: true };
}

async function restoreCancelledOrder(order) {
    const restored = { ...order };
    delete restored.cancelledAt;
    const saved = await wixData.update('WorkshopOrders', restored, SA);
    const logged = await appendSyncLog(saved, 'ההזמנה שוחזרה ביומן');
    const [participants, sketches] = await Promise.all([
        wixData.query('WorkshopParticipants').eq('orderId', order._id).find(SA),
        wixData.query('SketchSelections').eq('orderId', order._id).find(SA),
    ]);
    await Promise.all([
        ...participants.items.filter((p) => p.cancelledAt).map((p) => {
            const row = { ...p };
            delete row.cancelledAt;
            return wixData.update('WorkshopParticipants', row, SA);
        }),
        ...sketches.items.filter((s) => s.cancelledAt).map((s) => {
            const row = { ...s };
            delete row.cancelledAt;
            return wixData.update('SketchSelections', row, SA);
        }),
    ]);
    return logged;
}

function nextParticipantCounts(order, booking, workshopType) {
    const choices = booking?.participantsChoices?.serviceChoices || [];
    if (choices.length) return countParticipants(booking, workshopType, !!order.manualOrder);
    const total = Number(booking?.totalParticipants);
    if (!Number.isFinite(total) || total < 1) {
        return { adults: order.adults || 0, children: order.children || 0, pairs: 0, soloAdults: order.adults || 0 };
    }
    const children = Math.min(order.children || 0, total);
    const adults = Math.max(0, total - children);
    return { adults, children, pairs: 0, soloAdults: adults };
}

/** Applies calendar booking fields onto the matching WorkshopOrders row. */
export async function syncCalendarBookingToOrder(bookingInput, extendedInput) {
    let booking = bookingInput?.booking || bookingInput;
    let extended = extendedInput || (bookingInput?.booking ? bookingInput : null);
    const id = bookingIdOf(booking);
    if (!id) return { updated: false, reason: 'no_id' };

    const forcedCancelled = isCancelledBooking(booking);
    if (!booking?.contactDetails || !extractServiceId(booking) || booking.totalParticipants == null || !booking.status) {
        const fetched = await fetchExtendedBooking(id);
        if (fetched?.booking) {
            booking = { ...booking, ...fetched.booking };
            if (forcedCancelled) booking.status = bookingInput?.status || bookingInput?.booking?.status || booking.status;
            extended = fetched.extended || extended;
        }
    }

    let order = await findOrderByBookingId(id);
    if (!order) {
        if (bookingStatus(booking) === 'CONFIRMED') return importCalendarBooking(booking, extended);
        return { updated: false, reason: 'no_order' };
    }

    if (isCancelledBooking(booking)) return markOrderCancelledFromBooking(order);

    let restored = false;
    if (order.cancelledAt && bookingStatus(booking) === 'CONFIRMED') {
        order = await restoreCancelledOrder(order);
        restored = true;
    }

    const serviceId = extractServiceId(booking) || order.serviceId;
    const workshopType = serviceIdToWorkshopType(serviceId) || order.workshopType;
    const workshopStart = extractStart(booking) || (order.workshopStart ? new Date(order.workshopStart) : null);
    const workshopEnd = extractEnd(booking) || (order.workshopEnd ? new Date(order.workshopEnd) : null);
    const slot = bookingSlot(booking);
    const sessionId = slot.sessionId || slot.eventId || order.sessionId || null;
    const counts = nextParticipantCounts(order, booking, workshopType);
    const phone = contactPhone(booking) || order.organizerPhone || '';
    const name = contactName(booking);
    const email = booking?.contactDetails?.email || order.organizerEmail || '';
    const pay = ecomTotals(extended);
    const { staffId } = extractStaff(booking);

    const patch = { ...order };
    const changes = [];

    if (name && name !== 'לקוח' && name !== order.organizerName) {
        patch.organizerName = name;
        changes.push(`שם: ${name}`);
    }
    if (email && email !== order.organizerEmail) {
        patch.organizerEmail = email;
        changes.push('אימייל עודכן');
    }
    if (phone && phone !== order.organizerPhone) {
        patch.organizerPhone = phone;
        changes.push('טלפון עודכן');
    }
    if ((counts.adults || 0) !== (order.adults || 0) || (counts.children || 0) !== (order.children || 0)) {
        patch.adults = counts.adults;
        patch.children = counts.children;
        patch.rugCount = rugCountFor(workshopType, counts) + (Number(order.extraCandleCount) || 0);
        changes.push(`משתתפים: ${counts.adults} מבוגרים${counts.children ? ` + ${counts.children} ילדים` : ''}`);
    }
    if (workshopStart && (!order.workshopStart || new Date(order.workshopStart).getTime() !== workshopStart.getTime())) {
        patch.workshopStart = workshopStart;
        patch.deadlineAt = computeSketchEditingDeadline(workshopStart, order._createdDate).deadline;
        changes.push('מועד הסדנה עודכן');
    }
    if (workshopEnd && (!order.workshopEnd || new Date(order.workshopEnd).getTime() !== workshopEnd.getTime())) {
        patch.workshopEnd = workshopEnd;
    }
    if (sessionId && sessionId !== order.sessionId) {
        patch.sessionId = sessionId;
        changes.push('הסשן עודכן');
    }
    if (serviceId && serviceId !== order.serviceId) {
        patch.serviceId = serviceId;
        patch.workshopType = workshopType;
        changes.push('סוג הסדנה עודכן');
    }
    if (pay.ecomOrderId && pay.ecomOrderId !== order.ecomOrderId) {
        patch.ecomOrderId = pay.ecomOrderId;
        patch.ecomOrderNumber = pay.ecomOrderNumber;
        patch.paidTotal = pay.paidTotal || order.paidTotal || 0;
        patch.paidDiscount = pay.paidDiscount || 0;
        patch.couponCode = pay.couponCode;
        patch.couponName = pay.couponName;
        changes.push('פרטי תשלום עודכנו');
    } else if (pay.paidTotal && pay.paidTotal !== (order.paidTotal || 0)) {
        patch.paidTotal = pay.paidTotal;
        changes.push('סכום התשלום עודכן');
    }

    let updated = false;
    let saved = order;
    if (changes.length) {
        saved = await wixData.update('WorkshopOrders', patch, SA);
        await appendSyncLog(saved, `עודכן מיומן Wix Bookings: ${changes.join(' · ')}`);
        updated = true;
        if (order.workshopType === 'tufting' && patch.workshopStart) {
            reschedulePromoCouponsForOrder(order._id, patch.workshopStart).catch((err) => {
                console.error('[calendarBookingImport] reschedulePromoCouponsForOrder failed:', err?.message || err);
            });
        }
    }

    if (staffId && workshopStart) {
        const staffResult = await assignCalendarStaff({ staffId, workshopStart, serviceId }).catch((err) => {
            console.error('[calendarBookingImport] staff assign failed:', err?.message || err);
            return null;
        });
        if (staffResult?.assigned) updated = true;
    }

    return { updated: updated || restored, orderId: order._id };
}

function bookingFromEvent(event) {
    return event?.entity
        || event?.data?.booking
        || event?.booking
        || event?.data?.entity
        || null;
}

export async function syncCalendarBookingFromEvent(event, options = {}) {
    const eventBooking = bookingFromEvent(event);
    const id = bookingIdOf(eventBooking) || event?.data?.bookingId || event?.entityId || null;
    if (!id) return { updated: false, reason: 'no_id' };
    const fetched = await fetchExtendedBooking(id);
    let booking = fetched?.booking || eventBooking || { _id: id };
    if (options.status) booking = { ...booking, status: options.status };
    return syncCalendarBookingToOrder(booking, fetched?.extended || null);
}

async function loadServiceBookings(serviceIds, startDate, endDate, statuses) {
    if (!serviceIds?.length) return [];
    const statusList = (statuses || ['CONFIRMED']).map((s) => String(s).toUpperCase());
    const filters = [
        {
            'bookedEntity.item.slot.serviceId': { $in: serviceIds },
            startDate: { $gte: startDate.toISOString(), $lte: endDate.toISOString() },
        },
        {
            'booking.bookedEntity.slot.serviceId': { $in: serviceIds },
            'booking.startDate': { $gte: startDate.toISOString(), $lte: endDate.toISOString() },
        },
    ];
    const byId = new Map();
    for (const filter of filters) {
        try {
            const rows = await queryExtended(filter, { withEcomOrder: true });
            for (const entry of rows) {
                const booking = unwrapExtended(entry).booking;
                const id = bookingIdOf(booking);
                const status = bookingStatus(booking);
                if (!id || byId.has(id)) continue;
                if (statusList.length && status && !statusList.includes(status)) continue;
                byId.set(id, entry);
            }
            if (byId.size) break;
        } catch (err) {
            console.warn('[calendarBookingImport] range query failed:', err?.message || err);
        }
    }
    return [...byId.values()];
}

/** Backfill confirmed calendar bookings in range that have no WorkshopOrders row. */
export async function importUncoveredCalendarBookings({ startDate, endDate, serviceIds, coveredBookingIds }) {
    return syncCalendarBookingsInRange({ startDate, endDate, serviceIds, coveredBookingIds });
}

/** Import new calendar bookings and apply calendar edits onto existing orders. */
export async function syncCalendarBookingsInRange({ startDate, endDate, serviceIds, coveredBookingIds }) {
    const covered = coveredBookingIds instanceof Set ? coveredBookingIds : new Set(coveredBookingIds || []);
    const rows = await loadServiceBookings(serviceIds, startDate, endDate, ['CONFIRMED', 'CANCELED', 'DECLINED']);
    let changed = 0;
    for (const entry of rows) {
        const { booking, extended } = unwrapExtended(entry);
        const id = bookingIdOf(booking);
        if (!id) continue;
        try {
            if (!covered.has(id) && bookingStatus(booking) === 'CONFIRMED') {
                const imported = await importCalendarBooking(booking, extended);
                if (imported?.imported || imported?.updated) changed++;
                if (imported?.orderId) covered.add(id);
                continue;
            }
            if (!covered.has(id) && !isCancelledBooking(booking)) continue;
            const synced = await syncCalendarBookingToOrder(booking, extended);
            if (synced?.updated || synced?.imported) changed++;
        } catch (err) {
            console.error('[calendarBookingImport] sync failed for', id, err?.message || err);
        }
    }
    return changed;
}
