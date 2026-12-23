// Quote staff WhatsApp (ManyChat): assignment with role + early-arrival note, unassignment, cancellation.
import wixData from 'wix-data';
import { loadAddonsCatalog } from 'backend/quoteCore.js';
import { writeQuoteLog } from 'backend/quoteLog.js';
import { sendEmployeeTemplateMessage } from 'backend/employeeTemplates.js';
import { quoteVars, manyChatVars } from 'backend/quoteNotify.js';
import { effectiveDuties, staffDutiesOf } from 'public/custom-elements/quote-duties/staffDuties.js';

const SA = { suppressAuth: true, suppressHooks: true };
const SYSTEM = { type: 'system', name: 'מערכת', userId: '' };
const DEFAULT_ROLE = 'מדריך/ה סדנה';

async function loadStaff(ids) {
    if (!ids.length) return [];
    const res = await wixData.query('Dashboard_Roles').hasSome('_id', ids).limit(100).find(SA);
    return res.items.map((r) => ({ id: r._id, name: r.displayName || '', phone: r.phone || '' }));
}

const minusMinutes = (hhmm, mins) => {
    const [h, m] = String(hhmm || '').split(':').map(Number);
    if (Number.isNaN(h) || Number.isNaN(m)) return '';
    const t = (((h * 60 + m - mins) % 1440) + 1440) % 1440;
    return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
};

/** Role = the employee's add-on duties; arrival = event start minus the largest arrivalOffsetMinutes. */
function roleFor(quote, staffId, duties) {
    const extras = staffDutiesOf(duties, staffId);
    const offset = Math.max(0, ...extras.map((a) => a.arrivalOffsetMinutes || 0));
    const start = quote.eventStartTime || '';
    const arrivalTime = offset > 0 ? minusMinutes(start, offset) : start;
    return {
        role: extras.length ? extras.map((a) => `${a.emoji} ${a.title}`.trim()).join(', ') : DEFAULT_ROLE,
        arrivalTime,
        arrivalEarly: offset > 0 ? 'כן' : 'לא',
        arrivalNote: offset > 0
            ? `יש להגיע ${offset} דק׳ לפני תחילת האירוע (בשעה ${arrivalTime}) לצורך הכנת ${extras.filter((a) => a.arrivalOffsetMinutes > 0).map((a) => a.title).join(', ')}.`
            : `הגעה בשעת תחילת האירוע (${start}).`,
    };
}

const isConfirmed = (quote) => quote?.status === 'signed' && (Number(quote.paidAmount) > 0 || quote.selectedPaymentPlan === 'net');

/** Stable signature of what a staff member was told: duty ids + arrival time. */
const roleKey = (quote, staffId, duties) =>
    `${staffDutiesOf(duties, staffId).map((d) => d.id).sort().join(',')}|${roleFor(quote, staffId, duties).arrivalTime}`;

/**
 * Notifies new / removed staff, and staff whose role or arrival time changed,
 * once the event is confirmed (signed + paid). Returns the saved quote.
 */
export async function syncStaffNotifications(quote) {
    try {
        if (!isConfirmed(quote)) return quote;
        const assigned = quote.assignedStaffIds || [];
        const notified = quote.staffNotifiedIds || [];
        const sentRoles = quote.staffNotifiedRoles || {};
        const added = assigned.filter((id) => !notified.includes(id));
        const removed = notified.filter((id) => !assigned.includes(id));
        const catalog = await loadAddonsCatalog();
        const duties = effectiveDuties(quote.extras, assigned, quote.staffDuties, catalog);
        // Staff notified before signatures were stored got the training-based default.
        const defaults = effectiveDuties(quote.extras, assigned, {}, catalog);
        const changed = assigned.filter((id) => notified.includes(id)
            && (sentRoles[id] || roleKey(quote, id, defaults)) !== roleKey(quote, id, duties));
        if (!added.length && !removed.length && !changed.length) return quote;

        const staff = await loadStaff([...added, ...changed, ...removed]);
        const base = quoteVars(quote);
        const sentAdded = [];
        const roles = Object.fromEntries(Object.entries(sentRoles).filter(([id]) => assigned.includes(id)));
        const log = { assigned: [], removed: [] };
        for (const s of staff.filter((x) => added.includes(x.id) || changed.includes(x.id))) {
            const vars = manyChatVars({ ...base, displayName: s.name, ...roleFor(quote, s.id, duties) });
            if (await sendEmployeeTemplateMessage('employee_quote_assigned', s.phone, vars)) {
                if (added.includes(s.id)) sentAdded.push(s.id);
                roles[s.id] = roleKey(quote, s.id, duties);
                log.assigned.push(s.name);
            }
        }
        for (const s of staff.filter((x) => removed.includes(x.id))) {
            const vars = manyChatVars({ displayName: s.name, customerName: base.customerName, eventDate: base.eventDate, eventTime: base.eventTime, quoteNumber: base.quoteNumber });
            if (await sendEmployeeTemplateMessage('employee_quote_unassigned', s.phone, vars)) log.removed.push(s.name);
        }
        const staffNotifiedIds = [...notified.filter((id) => assigned.includes(id)), ...sentAdded];
        const fresh = await wixData.get('Quotes', quote._id, SA);
        const saved = await wixData.update('Quotes', { ...fresh, staffNotifiedIds, staffNotifiedRoles: roles }, SA);
        if (log.assigned.length || log.removed.length) await writeQuoteLog(quote._id, 'staff_notified', log, SYSTEM);
        return saved;
    } catch (err) {
        console.error('[quoteStaffNotify] sync failed:', err?.message || err);
        return quote;
    }
}

export async function notifyStaffCancelled(quote) {
    try {
        const ids = quote.staffNotifiedIds || [];
        if (!ids.length) return 0;
        const base = quoteVars(quote);
        let sent = 0;
        for (const s of await loadStaff(ids)) {
            const vars = manyChatVars({ displayName: s.name, customerName: base.customerName, eventDate: base.eventDate, eventTime: base.eventTime, quoteNumber: base.quoteNumber });
            if (await sendEmployeeTemplateMessage('employee_quote_cancelled', s.phone, vars)) sent++;
        }
        return sent;
    } catch (err) {
        console.error('[quoteStaffNotify] cancel notify failed:', err?.message || err);
        return 0;
    }
}
