// Paid private events for the manager schedule board. Read-only markers; staff stay on the quote.
import wixData from 'wix-data';
import { toDateKey } from 'backend/availabilityRules.js';
import { venueModeOf } from 'backend/quoteVenue.js';
import { quoteRugSize } from 'backend/quoteSketches.js';
import { loadAddonsCatalog } from 'backend/quoteCore.js';
import { effectiveDuties } from 'public/custom-elements/quote-duties/staffDuties.js';

const SA = { suppressAuth: true, suppressHooks: true };
const IL = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jerusalem', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});

function hhmm(t) {
    const m = /^(\d{1,2}):(\d{2})$/.exec(String(t || '').trim());
    return m ? `${m[1].padStart(2, '0')}:${m[2]}` : '';
}

/** Israel wall time → ISO instant, so the calendar can place the event. */
export function israelLocalIso(dateKey, hm) {
    const time = hhmm(hm);
    if (!dateKey || !time) return '';
    const target = `${dateKey} ${time}`;
    for (const offset of ['+02:00', '+03:00']) {
        const d = new Date(`${dateKey}T${time}:00${offset}`);
        const p = Object.fromEntries(IL.formatToParts(d).map((x) => [x.type, x.value]));
        if (`${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}` === target) return d.toISOString();
    }
    return '';
}

function mapEvent(q, catalog) {
    const dateKey = toDateKey(q.eventDate);
    if (!dateKey) return null;
    const outside = venueModeOf(q) === 'outside';
    const birthday = q.eventType === 'birthday';
    const kids = Number(q.participants) || 0;
    const adults = Number(q.adults) || 0;
    return {
        id: `quote:${q._id}`,
        dateKey,
        start: israelLocalIso(dateKey, q.eventStartTime),
        end: israelLocalIso(dateKey, q.eventEndTime),
        name: `${birthday ? 'יום הולדת' : 'אירוע'} · ${q.customerName || 'לקוח'}`,
        kind: birthday ? 'birthday' : 'event',
        outside,
        address: outside ? [q.eventAddress, q.venueApartment && `דירה ${q.venueApartment}`, q.venueFloor && `קומה ${q.venueFloor}`].filter(Boolean).join(', ') : '',
        notes: outside ? (q.venueNotes || '') : '',
        contactName: outside ? (q.venueContactName || '') : '',
        contactPhone: outside ? (q.venueContactPhone || '') : '',
        adults,
        children: kids,
        people: kids + adults,
        required: Number(q.requiredInstructors) || 0,
        workshop: q.requestedWorkshop || '',
        rugSize: quoteRugSize(q),
        quoteNotes: q.notes || '',
        notesVisible: !!q.notesVisibleToStaff,
        customerNotes: q.customerNotes || '',
        assignedIds: q.assignedStaffIds || [],
        // Catalog add-ons on this event; the client resolves duties from these + assignedIds.
        addons: effectiveDuties(q.extras, [], {}, catalog).map(({ id, title, emoji, trainedIds }) => ({ id, title, emoji, trainedIds })),
        duties: q.staffDuties || {},
        details: {
            quoteNumber: q.quoteNumber || '',
            customerName: q.customerName || '',
            customerPhone: q.customerPhone || '',
            customerEmail: q.customerEmail || '',
            companyName: q.companyName || '',
            companyRole: q.companyRole || '',
            eventType: birthday ? 'יום הולדת' : 'אירוע',
            workshopClosed: !!q.workshopClosed,
            status: q.status || '',
            signatureStatus: q.signatureStatus || '',
            paymentStatus: q.paymentStatus || '',
            paymentMethod: q.selectedPaymentMethod || '',
            totalAmount: Number(q.totalAmount) || 0,
            depositAmount: Number(q.depositAmount) || 0,
            balanceAmount: Number(q.balanceAmount) || 0,
            paidAmount: Number(q.paidAmount) || 0,
            venueType: q.venueType || '',
            venueFloor: q.venueFloor || '',
            venueApartment: q.venueApartment || '',
            venueNotes: q.venueNotes || '',
            eventAddress: q.eventAddress || '',
            eventLocation: q.eventLocation || '',
            extras: (q.extras || []).map((x) => ({
                title: x.title || x.name || '',
                emoji: catalog.find((a) => a.id === x.id)?.emoji || '',
            })).filter((x) => x.title),
        },
    };
}

/** Calendar-blocked quotes in range. Same set the order dashboard shows. */
export async function listScheduleQuoteEvents(fromKey, toKey) {
    const res = await wixData.query('Quotes')
        .ge('eventDate', new Date(`${fromKey}T00:00:00Z`))
        .le('eventDate', new Date(`${toKey}T23:59:59Z`))
        .ne('status', 'cancelled')
        .limit(200)
        .find(SA)
        .catch(() => ({ items: [] }));
    const catalog = await loadAddonsCatalog().catch(() => []);
    return (res.items || [])
        .filter((q) => q.calendarEventId)
        .map((q) => mapEvent(q, catalog))
        .filter((e) => e && e.dateKey >= fromKey && e.dateKey <= toKey);
}
