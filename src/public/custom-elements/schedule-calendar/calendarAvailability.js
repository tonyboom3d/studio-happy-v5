/** Employee-submitted availability vs. workshop sessions (manager board). Reads cal.cache only. */
import { hmToMin, dowOf } from './calendarLayout.js';

const SLOT_LABELS = { morning: 'בוקר', afternoon: 'צהריים', evening: 'ערב' };
const STATUS_CLASS = { SCHEDULED: 'sched', STANDBY: 'wait', SUBMITTED: 'open' };
const STATUS_TEXT = { SCHEDULED: 'משובץ', STANDBY: 'בהמתנה', SUBMITTED: 'הוגש' };

const escAttr = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/** Mirrors backend classifyShiftSlot (Friday has no evening). */
export function slotKind(dateKey, startTime) {
    const start = String(startTime || '').trim();
    if (!/^\d{2}:\d{2}$/.test(start)) return null;
    if (dowOf(dateKey) === 5) return start < '12:30' ? 'morning' : 'afternoon';
    if (start < '12:30') return 'morning';
    return start < '16:30' ? 'afternoon' : 'evening';
}

export function slotLabel(sub) {
    return SLOT_LABELS[slotKind(sub.date, sub.startTime)] || 'משמרת';
}

export function isOpenSub(s) {
    return s?.status === 'SUBMITTED' || s?.status === 'STANDBY';
}

/** Every row of the employee that day (own + manager-created), by start time. */
export function dayRows(cal, dateKey, employeeId) {
    return (cal.cache.subsByDate[dateKey] || [])
        .filter(s => s.employeeId === employeeId)
        .sort((a, b) => (a.startTime || '').localeCompare(b.startTime || ''));
}

/** Rows the employee submitted (manager-created and optimistic rows excluded). */
export function submittedRows(cal, dateKey, employeeId) {
    return dayRows(cal, dateKey, employeeId).filter(s => !s.byManager && !String(s.id).startsWith('tmp-'));
}

export function onVacationDay(cal, employeeId, dateKey) {
    return (cal.cache.vacations || []).some(v => v.employeeId === employeeId && v.startDate <= dateKey && dateKey <= v.endDate);
}

/** Best relation of rows to a session: covers > partial > other > none. Open rows win ties. */
export function sessionMatch(rows, ev) {
    if (!rows.length) return { level: 'none', sub: null };
    const ordered = [...rows.filter(isOpenSub), ...rows.filter(s => !isOpenSub(s))];
    if (ev.startMin == null) return { level: 'covers', sub: ordered[0] };
    let partial = null;
    for (const s of ordered) {
        const a = hmToMin(s.startTime);
        const b = hmToMin(s.endTime);
        if (a === null || b === null) continue;
        if (a <= ev.startMin && b >= ev.endMin) return { level: 'covers', sub: s };
        if (!partial && a < ev.endMin && b > ev.startMin) partial = s;
    }
    return partial ? { level: 'partial', sub: partial } : { level: 'other', sub: ordered[0] };
}

/** Unassigned, not-on-vacation employees with an open submission matching the session. */
export function sessionAvailability(cal, ev) {
    let covers = 0;
    let skilled = 0;
    let partial = 0;
    for (const e of cal.cache.employees) {
        if (!e.active || ev.assignedIds.includes(e.id) || onVacationDay(cal, e.id, ev.dateKey)) continue;
        const m = sessionMatch(submittedRows(cal, ev.dateKey, e.id), ev);
        if (!isOpenSub(m.sub)) continue;
        if (m.level === 'covers') {
            covers++;
            if ((e.skillIds || []).includes(ev.typeId)) skilled++;
        } else if (m.level === 'partial') partial++;
    }
    return { covers, skilled, partial };
}

/** Toolbar "הגשות" filter. Scope = selected employees, else all active employees. */
export function passesSubmittedFilter(cal, ev) {
    const mode = cal.filters.submitted;
    if (!mode) return true;
    const ids = cal.filters.employeeIds.length
        ? cal.filters.employeeIds
        : cal.cache.employees.filter(e => e.active).map(e => e.id);
    const any = ids.some(id => {
        const level = sessionMatch(submittedRows(cal, ev.dateKey, id), ev).level;
        return level === 'covers' || level === 'partial';
    });
    return mode === 'submitted' ? any : !any;
}

/** Active employees of a day split by whether they submitted availability for it. */
export function dayRoster(cal, dateKey) {
    const submitted = [];
    const notSubmitted = [];
    for (const emp of cal.cache.employees.filter(e => e.active)) {
        const entry = {
            emp,
            rows: dayRows(cal, dateKey, emp.id),
            own: submittedRows(cal, dateKey, emp.id),
            vacation: onVacationDay(cal, emp.id, dateKey),
        };
        (entry.own.length ? submitted : notSubmitted).push(entry);
    }
    const byName = (a, b) => a.emp.displayName.localeCompare(b.emp.displayName, 'he');
    return { submitted: submitted.sort(byName), notSubmitted: notSubmitted.sort(byName) };
}

/** Slot pill: "בוקר 08:30–15:30". `action` makes open slots clickable. */
export function slotChipHtml(s, { action = '', active = false, match = '' } = {}) {
    const cls = ['sc-slot', STATUS_CLASS[s.status] || 'open', match, active ? 'active' : '', s.byManager ? 'mgr' : ''].filter(Boolean).join(' ');
    const hours = s.startTime && s.endTime ? `${s.startTime}–${s.endTime}` : '';
    const tip = `${STATUS_TEXT[s.status] || s.status}${s.byManager ? ' · נוצר ע״י מנהל/ת' : ''}${match === 'covers' ? ' · מכסה את המפגש' : (match === 'partial' ? ' · מכסה חלקית' : '')}`;
    const body = `<b>${escAttr(slotLabel(s))}</b> <span dir="ltr">${escAttr(hours)}</span>`;
    if (action && isOpenSub(s)) {
        return `<button type="button" class="${cls}" data-action="${action}" data-sub="${escAttr(s.id)}" data-emp="${escAttr(s.employeeId)}" data-date="${escAttr(s.date)}" title="${escAttr(`${tip} · לחצו לשיבוץ`)}">${body}</button>`;
    }
    return `<span class="${cls}" title="${escAttr(tip)}">${body}</span>`;
}
