/**
 * TEST ONLY, read-only. Delete after use.
 * Checks if availability slot.sessionId === Calendar V3 event _id.
 * Run (Admin): checkSessionIdMatch('<CLASS serviceId>', 'YYYY-MM-DD')
 */
import { Permissions, webMethod } from 'wix-web-module';
import { availabilityCalendar } from 'wix-bookings.v2';
import { services } from '@wix/bookings';
import { events } from '@wix/calendar';
import { auth } from '@wix/essentials';

const TZ = 'Asia/Jerusalem';
const addDays = (k, n) => {
    const d = new Date(`${k}T12:00:00Z`);
    d.setUTCDate(d.getUTCDate() + n);
    return d.toISOString().slice(0, 10);
};

export const checkSessionIdMatch = webMethod(Permissions.Admin, async (serviceId, dateKey) => {
    const service = await auth.elevate(services.getService)(serviceId);
    const scheduleId = service?.schedule?._id;
    if (!scheduleId) throw new Error('service has no schedule');

    const avail = await availabilityCalendar.queryAvailability({
        filter: { serviceId, startDate: `${dateKey}T00:00:00.000Z`, endDate: `${addDays(dateKey, 7)}T00:00:00.000Z` },
    }, { slotsPerDay: 50 });

    const evRes = await auth.elevate(events.queryEvents)(
        { cursorPaging: { limit: 100 } },
        { fromLocalDate: `${dateKey}T00:00:00`, toLocalDate: `${addDays(dateKey, 8)}T00:00:00`, timeZone: TZ },
    );
    const evs = (evRes?.events || []).filter((e) => e.scheduleId === scheduleId && e.type === 'CLASS');
    const evIds = new Set(evs.map((e) => e._id));

    const slots = (avail.availabilityEntries || []).map((e) => ({
        sessionId: e.slot?.sessionId || null,
        eventId: e.slot?.eventId || null,
        start: e.slot?.startDate,
        matchesEventId: evIds.has(e.slot?.sessionId) || evIds.has(e.slot?.eventId),
    }));
    return {
        scheduleId,
        slotCount: slots.length,
        eventCount: evs.length,
        matched: slots.filter((s) => s.matchesEventId).length,
        slots: slots.slice(0, 10),
        eventIds: evs.slice(0, 10).map((e) => ({ id: e._id, start: e.start?.localDate })),
    };
});
