/** Submitted shift slots vs. workshops, for the submission tracker. Pure helpers over admin data. */

const SLOT_LABELS = { morning: 'בוקר', afternoon: 'צהריים', evening: 'ערב' };
const hmFmt = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Jerusalem', hour: '2-digit', minute: '2-digit', hour12: false });

function toMin(hm) {
    if (!/^\d{1,2}:\d{2}$/.test(hm || '')) return null;
    const [h, m] = hm.split(':').map(Number);
    return h * 60 + m;
}

function isoMin(iso) {
    if (!iso) return null;
    const dt = new Date(iso);
    return Number.isNaN(dt.getTime()) ? null : toMin(hmFmt.format(dt));
}

/** Mirrors backend classifyShiftSlot (Friday has no evening). */
export function slotLabel(sub) {
    const start = String(sub.startTime || '');
    if (!/^\d{2}:\d{2}$/.test(start)) return 'משמרת';
    const dow = new Date(`${sub.date}T12:00:00Z`).getUTCDay();
    if (dow === 5) return SLOT_LABELS[start < '12:30' ? 'morning' : 'afternoon'];
    if (start < '12:30') return SLOT_LABELS.morning;
    return SLOT_LABELS[start < '16:30' ? 'afternoon' : 'evening'];
}

export function isOpen(s) {
    return s?.status === 'SUBMITTED' || s?.status === 'STANDBY';
}

/** Rows the employee submitted themselves (no manager-created, no rejected). */
export function ownRows(subs) {
    return subs.filter(s => !s.byManager && s.status !== 'REJECTED');
}

/** Session ranges (minutes) of a workshop type that day. */
export function typeRanges(t) {
    return (t?.slots || []).map(s => {
        const a = isoMin(s.start);
        if (a === null) return null;
        let b = isoMin(s.end);
        if (b === null || b <= a) b = a + 90;
        return { a, b };
    }).filter(Boolean);
}

/** 'fit' when an open submitted slot covers a session, 'part' when it overlaps one, else ''. Also returns that slot. */
export function workshopFit(ranges, subs) {
    let part = null;
    for (const s of subs.filter(isOpen)) {
        const a = toMin(s.startTime);
        const b = toMin(s.endTime);
        if (a === null || b === null) continue;
        if (!ranges.length) return { fit: 'fit', sub: s };
        if (ranges.some(r => a <= r.a && b >= r.b)) return { fit: 'fit', sub: s };
        if (!part && ranges.some(r => a < r.b && b > r.a)) part = s;
    }
    return part ? { fit: 'part', sub: part } : { fit: '', sub: null };
}
