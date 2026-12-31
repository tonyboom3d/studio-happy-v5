/** Studio jobs (עבודות סטודיו) inside the submission tracker: day chips, workshop button and form bar. */
import { esc } from '../../schedule-calendar/calendarViews.js';
import { ilParts, hmToMin } from '../../schedule-calendar/calendarLayout.js';
import { STUDIO_JOB_LABELS, studioJobIcon, studioDefaultTimes } from '../../schedule-calendar/calendarStudioJobs.js';

const TIMING_LABELS = { BEFORE: 'לפני הסדנה', AFTER: 'אחרי הסדנה' };
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

const jobsOn = (d, dateKey) => (d.studioJobs || []).filter(j => j.dateKey === dateKey);
const typeOn = (d, dateKey, typeId) => (d.days?.[dateKey]?.types || []).find(t => t.typeId === typeId);
const firstName = (name) => String(name || '').trim().split(/\s+/)[0] || '';

/** "🧶 name" list of everyone doing a studio job around one workshop type that day. */
export function studioStaffLine(d, dateKey, typeId) {
    const byId = Object.fromEntries((d.employees || []).map(e => [e.id, e]));
    return jobsOn(d, dateKey).filter(j => j.workshopTypeId === typeId)
        .map(j => `${studioJobIcon(j)} ${firstName(byId[j.employeeId]?.displayName)}`).join(', ');
}

/** The open employee's studio jobs on a day: saved ones and pending ones. */
export function renderStudioChips(d, emp, dateKey, canAssign, st) {
    const chip = (j, pending) => {
        const label = `${STUDIO_JOB_LABELS[j.jobType] || ''} ${j.startTime}–${j.endTime}`;
        const tip = `${label} · ${TIMING_LABELS[j.timing] || ''} · ${j.workshopName || ''}${pending ? ' · טרם נשמר' : ''}`;
        const action = pending ? `data-action="admin-trk-draft-del" data-kind="studio" data-key="${esc(j.id)}"` : `data-action="admin-trk-sj-remove" data-id="${esc(j.id)}"`;
        return `<div class="trk-sj-chip ${pending ? 'pending' : ''}" title="${esc(tip)}">
            <span>${studioJobIcon(j)} ${esc(label)}</span>
            ${canAssign ? `<button type="button" ${action} aria-label="הסרת עבודת סטודיו">✕</button>` : ''}
        </div>`;
    };
    const saved = jobsOn(d, dateKey).filter(j => j.employeeId === emp.id).map(j => chip(j, false));
    const pending = st.studioDraft.filter(x => x.employeeId === emp.id && x.dateKey === dateKey).map(x => chip({ ...x.job, id: x.id }, true));
    return saved.concat(pending).join('');
}

export function renderStudioAddButton(dateKey, typeId) {
    return `<button type="button" class="trk-sj-add" data-action="admin-trk-sj-open" data-date="${esc(dateKey)}" data-type="${esc(typeId)}">+ עבודת סטודיו</button>`;
}

function timesFor(d, f) {
    const slot = typeOn(d, f.dateKey, f.typeId)?.slots?.[f.session] || {};
    const after = (d.workshopTypes || []).find(t => t.id === f.typeId)?.studioAfterMinutes;
    return studioDefaultTimes(slot.start, slot.end, after, f.timing);
}

export function renderStudioBar(d, emp, st) {
    const f = st.studio;
    const type = f && typeOn(d, f.dateKey, f.typeId);
    if (!type || !emp) return '';
    const sel = (field, val, list) => `<select class="trk-sj-in" data-action="admin-trk-sj-field" data-field="${field}">${list.map(([v, l]) => `<option value="${esc(v)}" ${String(val) === String(v) ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
    const time = (field) => `<input type="text" inputmode="numeric" maxlength="5" class="epa-time-input" data-action="admin-trk-sj-field" data-field="${field}" value="${esc(f[field])}" placeholder="HH:MM">`;
    const slots = type.slots || [];
    return `<div class="trk-bar trk-sj-bar" id="trkSjBar">
        <span><b>${esc(emp.displayName)}</b> · ${f.dateKey.slice(8)}/${f.dateKey.slice(5, 7)} · ${esc(type.name)}</span>
        ${slots.length > 1 ? sel('session', f.session, slots.map((s, i) => [i, s.start ? ilParts(s.start).hm : `מפגש ${i + 1}`])) : ''}
        ${sel('jobType', f.jobType, Object.entries(STUDIO_JOB_LABELS))}
        ${sel('timing', f.timing, Object.entries(TIMING_LABELS))}
        ${time('startTime')}<span>–</span>${time('endTime')}
        <button type="button" class="epa-btn primary" data-action="admin-trk-sj-save">הוספה לרשימה</button>
        <button type="button" class="epa-btn" data-action="admin-trk-sj-cancel">ביטול</button>
    </div>`;
}

/** Drops the calendar cache so the board reloads with the change. */
export function staleCalendar(ce) {
    if (ce._cal) ce._cal.cache.loaded = {};
}

export function handleStudioClick(ce, action, target, st) {
    const d = ce._adminData;
    if (!d?.permissions?.manageScheduling) return true;
    switch (action) {
        case 'admin-trk-sj-open': {
            const f = { dateKey: target.dataset.date, typeId: target.dataset.type, session: 0, jobType: 'STUDIO', timing: 'BEFORE' };
            st.studio = Object.assign(f, timesFor(d, f));
            ce.render();
            return true;
        }
        case 'admin-trk-sj-cancel':
            st.studio = null;
            ce.render();
            return true;
        case 'admin-trk-sj-save': {
            const f = st.studio;
            const type = f && typeOn(d, f.dateKey, f.typeId);
            if (!type || !st.empId) return true;
            if (!TIME_RE.test(f.startTime) || !TIME_RE.test(f.endTime) || hmToMin(f.startTime) >= hmToMin(f.endTime)) {
                ce._toast('יש להזין שעות תקינות (HH:MM, סיום אחרי התחלה).', 'error');
                return true;
            }
            const job = {
                workshopTypeId: f.typeId,
                workshopName: type.name,
                sessionStart: type.slots?.[f.session]?.start || '',
                jobType: f.jobType,
                timing: f.timing,
                startTime: f.startTime,
                endTime: f.endTime,
            };
            const id = [st.empId, f.dateKey, job.workshopTypeId, job.sessionStart, job.jobType, job.timing].join('|');
            const item = {
                id, employeeId: st.empId, dateKey: f.dateKey, job,
                label: `${STUDIO_JOB_LABELS[job.jobType]} ${job.startTime}–${job.endTime}`,
            };
            st.studioDraft = st.studioDraft.filter(x => x.id !== id).concat(item);
            st.studio = null;
            ce.render();
            return true;
        }
        case 'admin-trk-sj-remove':
            staleCalendar(ce);
            ce._startBusy('מסיר עבודת סטודיו…');
            ce._dispatch('adminStudioRemove', { jobId: target.dataset.id, notify: st.notify });
            return true;
        default:
            return true; // fields are handled on change
    }
}

export function handleStudioChange(ce, input, st) {
    const f = st.studio;
    const field = input.dataset.field;
    if (!f || !field) return true;
    f[field] = field === 'session' ? Number(input.value) : input.value.trim();
    if (field === 'session' || field === 'timing') {
        Object.assign(f, timesFor(ce._adminData, f));
        ce.render();
    }
    return true;
}
