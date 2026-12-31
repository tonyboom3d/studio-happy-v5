/** Studio jobs (עבודות סטודיו כללי / גלגול צמר) in the session + day drawers. */
import { ilParts, hmToMin, minToHm } from './calendarLayout.js';
import { empById, onVacation, studioJobsForEvent, studioJobsOnDate } from './calendarStore.js';
import { esc } from './calendarViews.js';

export const STUDIO_JOB_LABELS = { STUDIO: 'עבודת סטודיו כללי', WOOL: 'גלגול צמר' };
const TIMING_LABELS = { BEFORE: 'לפני הסדנה', AFTER: 'אחרי הסדנה' };
const JOB_ICON = { STUDIO: '🧹', WOOL: '🧶' };
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const BEFORE_MIN = 30;

export const studioJobIcon = (job) => JOB_ICON[job.jobType] || '🧹';

/** Default HH:MM range: 30 min before the session, or `afterMinutes` after it. */
export function studioDefaultTimes(start, end, afterMinutes, timing) {
    const s = start ? ilParts(start) : null;
    if (!s) return { startTime: '', endTime: '' };
    if (timing === 'BEFORE') return { startTime: minToHm(s.minutes - BEFORE_MIN), endTime: s.hm };
    const endMin = end ? ilParts(end).minutes : s.minutes + 90;
    return { startTime: minToHm(endMin), endTime: minToHm(endMin + (afterMinutes || 30)) };
}

function defaultTimes(cal, ev, timing) {
    const type = cal.cache.workshopTypes.find(t => t.id === ev.typeId);
    return studioDefaultTimes(ev.start, ev.end, type?.studioAfterMinutes, timing);
}

function newForm(cal, ev) {
    return { eventId: ev.id, employeeId: '', jobType: 'STUDIO', timing: 'BEFORE', ...defaultTimes(cal, ev, 'BEFORE') };
}

function jobRow(cal, job, byId, removable) {
    const name = byId[job.employeeId]?.displayName || 'עובד/ת';
    const tmp = String(job.id).startsWith('tmp-');
    return `<div class="sc-row">
        <div class="sc-row-main"><b>${esc(name)}</b>
            <div class="sc-row-sub">${studioJobIcon(job)} ${esc(STUDIO_JOB_LABELS[job.jobType] || '')} · ${esc(TIMING_LABELS[job.timing] || '')} · <span dir="ltr">${esc(job.startTime)}–${esc(job.endTime)}</span>${!removable && job.workshopName ? ` · ${esc(job.workshopName)}` : ''}</div>
        </div>
        ${removable ? `<div class="sc-row-actions"><button type="button" class="sc-btn danger sm" data-action="cal-sj-remove" data-id="${esc(job.id)}" ${tmp ? 'disabled' : ''}>הסרה</button></div>` : ''}
    </div>`;
}

function renderForm(cal, ev, f) {
    const sessionIds = new Set(ev.assignedIds);
    const opts = cal.cache.employees
        .filter(e => e.active && !onVacation(cal, e.id, ev.dateKey))
        .sort((a, b) => a.displayName.localeCompare(b.displayName, 'he'))
        .map(e => `<option value="${esc(e.id)}" ${f.employeeId === e.id ? 'selected' : ''}>${esc(e.displayName)}${sessionIds.has(e.id) ? ' (בסדנה)' : ''}</option>`).join('');
    const sel = (id, val, list) => `<select id="${id}" data-action="cal-sj-field">${Object.entries(list).map(([v, l]) => `<option value="${v}" ${val === v ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
    return `<div class="sc-picker">
        <div class="sc-picker-head"><span>שיבוץ לעבודת סטודיו</span><button type="button" class="sc-icon-btn" style="width:24px;height:24px;font-size:14px" data-action="cal-sj-cancel" aria-label="סגירה">✕</button></div>
        <div class="sc-inline" style="padding:8px;flex-wrap:wrap">
            <select id="scSjEmp" data-action="cal-sj-field"><option value="">בחירת עובד/ת…</option>${opts}</select>
            ${sel('scSjType', f.jobType, STUDIO_JOB_LABELS)}
            ${sel('scSjTiming', f.timing, TIMING_LABELS)}
            <input type="text" inputmode="numeric" maxlength="5" class="epa-time-input" id="scSjStart" data-action="cal-sj-field" value="${esc(f.startTime)}" placeholder="HH:MM">
            <span>–</span>
            <input type="text" inputmode="numeric" maxlength="5" class="epa-time-input" id="scSjEnd" data-action="cal-sj-field" value="${esc(f.endTime)}" placeholder="HH:MM">
            <button type="button" class="sc-btn primary sm" data-action="cal-sj-save">שיבוץ</button>
        </div>
    </div>`;
}

/** Studio-jobs block for the session drawer's staff tab. */
export function renderStudioJobs(cal, ev) {
    if (ev.quote) return '';
    const byId = empById(cal);
    const jobs = studioJobsForEvent(cal, ev).sort((a, b) => a.startTime.localeCompare(b.startTime));
    const f = cal.studioForm?.eventId === ev.id ? cal.studioForm : null;
    return `<div class="sc-section"><h4>🧶 עבודות סטודיו (${jobs.length})</h4>
        ${jobs.map(j => jobRow(cal, j, byId, true)).join('') || '<div class="sc-empty">אין עבודות סטודיו למפגש זה</div>'}
        ${f ? renderForm(cal, ev, f) : '<div><button type="button" class="sc-btn sm" data-action="cal-sj-open">+ שיבוץ לעבודת סטודיו</button></div>'}
    </div>`;
}

/** Read-only list for the day drawer. */
export function renderDayStudioJobs(cal, dateKey) {
    const jobs = studioJobsOnDate(cal, dateKey).sort((a, b) => a.startTime.localeCompare(b.startTime));
    if (!jobs.length) return '';
    const byId = empById(cal);
    return `<div class="sc-section"><h4>🧶 עבודות סטודיו ביום זה (${jobs.length})</h4>${jobs.map(j => jobRow(cal, j, byId, false)).join('')}</div>`;
}

function syncForm(ce, f) {
    const val = (id) => ce.querySelector(id)?.value ?? '';
    f.employeeId = val('#scSjEmp');
    f.jobType = val('#scSjType') || f.jobType;
    f.timing = val('#scSjTiming') || f.timing;
    f.startTime = val('#scSjStart').trim();
    f.endTime = val('#scSjEnd').trim();
}

/** `change` on form fields: timing switch refills the default hours. */
export function handleStudioJobChange(ce, cal, input, ctx) {
    const f = cal.studioForm;
    if (!f) return true;
    const prevTiming = f.timing;
    syncForm(ce, f);
    if (input.id === 'scSjTiming' && f.timing !== prevTiming) {
        const ev = ctx.currentEvent(cal);
        if (ev) Object.assign(f, defaultTimes(cal, ev, f.timing));
        ctx.paintDrawer(ce);
    }
    return true;
}

/** Clicks for `cal-sj-*`. ctx: { currentEvent, runOp, toast, paintDrawer }. */
export function handleStudioJobClick(ce, cal, action, ds, ctx) {
    const ev = ctx.currentEvent(cal);
    switch (action) {
        case 'cal-sj-open':
            if (ev) cal.studioForm = newForm(cal, ev);
            ctx.paintDrawer(ce);
            return true;
        case 'cal-sj-cancel':
            cal.studioForm = null;
            ctx.paintDrawer(ce);
            return true;
        case 'cal-sj-field':
            return true; // handled on change
        case 'cal-sj-save': {
            const f = cal.studioForm;
            if (!ev || !f) return true;
            syncForm(ce, f);
            if (!f.employeeId) { ctx.toast(ce, 'יש לבחור עובד/ת.', 'error'); return true; }
            if (!TIME_RE.test(f.startTime) || !TIME_RE.test(f.endTime) || hmToMin(f.startTime) >= hmToMin(f.endTime)) {
                ctx.toast(ce, 'יש להזין שעות תקינות (HH:MM, סיום אחרי התחלה).', 'error');
                return true;
            }
            const name = empById(cal)[f.employeeId]?.displayName || 'העובד/ת';
            const job = {
                workshopTypeId: ev.typeId,
                workshopName: ev.name,
                sessionStart: ev.start || '',
                jobType: f.jobType,
                jobLabel: STUDIO_JOB_LABELS[f.jobType],
                timing: f.timing,
                startTime: f.startTime,
                endTime: f.endTime,
            };
            cal.studioForm = null;
            ctx.runOp(ce, 'studioAdd', ev.dateKey, { employeeId: f.employeeId, job }, 'calendarStudioAdd',
                `${name} שובץ/ה ל${STUDIO_JOB_LABELS[f.jobType]}`);
            return true;
        }
        case 'cal-sj-remove': {
            const job = (cal.cache.studioJobs || []).find(j => j.id === ds.id);
            if (!job) return true;
            const name = empById(cal)[job.employeeId]?.displayName || 'העובד/ת';
            ctx.runOp(ce, 'studioRemove', job.dateKey, { jobId: job.id }, 'calendarStudioRemove', `${name} הוסר/ה מ${STUDIO_JOB_LABELS[job.jobType]}`);
            return true;
        }
        default:
            return false;
    }
}
