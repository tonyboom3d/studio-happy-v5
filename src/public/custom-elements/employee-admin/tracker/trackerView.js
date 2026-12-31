/**
 * Submission tracker ("מעקב הגשות"): per-employee monthly progress, and an inline month
 * calendar per employee (submissions, time off, workshops + staff) with multi-select assign.
 */
import { colorForType } from '../../schedule-calendar/calendarColors.js';
import { slotLabel, ownRows, typeRanges, workshopFit } from './trackerSlots.js';
import { studioStaffLine, renderStudioChips, renderStudioAddButton, renderStudioBar } from './trackerStudio.js';

const DOW = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];
const SUB_CLASS = { SUBMITTED: 'sub', STANDBY: 'stby', SCHEDULED: 'sch', REJECTED: 'rej' };
const SUB_LABEL = { SUBMITTED: 'הוגש', STANDBY: 'בהמתנה', SCHEDULED: 'משובץ/ת', REJECTED: 'נדחה' };

const hmFmt = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Jerusalem', hour: '2-digit', minute: '2-digit', hour12: false });

export function esc(str) {
    return String(str ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export function trkState(ce) {
    if (!ce._trk) ce._trk = { empId: null, sel: new Map(), studioDraft: [], notify: true, tableOpen: false, dayFilter: '', empFilter: '', showSlots: false };
    return ce._trk;
}

function todayKey() {
    const n = new Date();
    return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}-${String(n.getDate()).padStart(2, '0')}`;
}

function hm(iso) {
    if (!iso) return '';
    const dt = new Date(iso);
    return Number.isNaN(dt.getTime()) ? '' : hmFmt.format(dt);
}

function firstName(name) {
    return String(name || '').trim().split(/\s+/)[0] || '';
}

function monthKeys(monthKey) {
    const [y, m] = monthKey.split('-').map(Number);
    const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const lead = new Date(Date.UTC(y, m - 1, 1)).getUTCDay();
    return { lead, keys: Array.from({ length: days }, (_, i) => `${monthKey}-${String(i + 1).padStart(2, '0')}`) };
}

function pctOf(t) {
    if (!t.required) return 100;
    return Math.min(100, Math.round((t.submitted / t.required) * 100));
}

function level(pct) {
    if (pct >= 100) return 'done';
    return pct < 50 ? 'low' : '';
}

/** Workshops of one day with paid headcount, time range and assigned staff. */
export function dayWorkshops(d, dateKey) {
    return (d.days?.[dateKey]?.types || []).map(t => {
        const slots = t.slots || [];
        const people = slots.reduce((s, x) => s + (x.adults || 0) + (x.children || 0), 0);
        const times = slots.map(s => hm(s.start)).filter(Boolean);
        return { typeId: t.typeId, name: t.name, people, times, ranges: typeRanges(t), assignedIds: t.assignedEmployeeIds || [] };
    }).sort((a, b) => (a.times[0] || '99').localeCompare(b.times[0] || '99'));
}

function vacationOn(vacs, dateKey) {
    return vacs.find(v => v.startDate <= dateKey && dateKey <= v.endDate) || null;
}

const FIT_RANK = { fit: 0, part: 1, '': 2 };

/** One day of one employee: rows, lock state and workshops ranked by fit to the submitted slots. */
function dayInfo(d, emp, dateKey, ctx) {
    const subs = ctx.subs.filter(s => s.date === dateKey).sort((a, b) => (a.startTime || '').localeCompare(b.startTime || ''));
    const own = ownRows(subs);
    const vac = vacationOn(ctx.vacs, dateKey);
    const hol = (d.settings?.holidays || []).find(h => h.date === dateKey);
    const closed = hol?.mode === 'CLOSED';
    const past = dateKey < ctx.today;
    const vacApproved = vac?.status === 'APPROVED';
    const workshops = dayWorkshops(d, dateKey)
        .map(ws => ({ ...ws, ...workshopFit(ws.ranges, own) }))
        .sort((a, b) => FIT_RANK[a.fit] - FIT_RANK[b.fit]);
    return { subs, own, vac, hol, closed, past, vacApproved, workshops, locked: past || closed || vacApproved };
}

function empContext(d, emp) {
    return {
        today: todayKey(),
        subs: (d.submissions || []).filter(s => s.employeeId === emp.id),
        vacs: (d.monthVacations || []).filter(v => v.employeeId === emp.id && v.status !== 'REJECTED'),
    };
}

/** Selection keys of unassigned, open workshops covered by the employee's submitted slots. */
export function fitKeys(d, emp) {
    const ctx = empContext(d, emp);
    return monthKeys(d.monthKey).keys.flatMap(k => {
        const info = dayInfo(d, emp, k, ctx);
        if (info.locked) return [];
        return info.workshops.filter(ws => ws.fit === 'fit' && !ws.assignedIds.includes(emp.id)).map(ws => `${k}|${ws.typeId}`);
    });
}

/** Batch items for the selection: one per date and matched submission, so the right slot gets scheduled. */
export function selectionItems(d, emp, sel) {
    const ctx = empContext(d, emp);
    const groups = {};
    for (const key of sel) {
        const [dateKey, typeId] = key.split('|');
        const ws = dayInfo(d, emp, dateKey, ctx).workshops.find(w => w.typeId === typeId);
        const subId = ws?.sub?.id || '';
        const g = `${dateKey}|${subId}`;
        if (!groups[g]) groups[g] = { dateKey, workshopTypeIds: [], ...(subId ? { submissionId: subId } : {}) };
        groups[g].workshopTypeIds.push(typeId);
    }
    return Object.values(groups).sort((a, b) => a.dateKey.localeCompare(b.dateKey));
}

function renderWorkshop(ce, d, emp, dateKey, ws, { locked }) {
    const st = trkState(ce);
    const key = `${emp.id}|${dateKey}|${ws.typeId}`;
    const mine = ws.assignedIds.includes(emp.id);
    const selected = st.sel.has(key);
    const skilled = (emp.skillIds || []).includes(ws.typeId);
    const byId = Object.fromEntries((d.employees || []).map(e => [e.id, e]));
    const staff = ws.assignedIds.map(id => firstName(byId[id]?.displayName)).filter(Boolean);
    const col = colorForType(ws.typeId, d.workshopTypes).border;
    const fit = mine ? '' : ws.fit;
    const cls = ['trk-ws', ws.people ? '' : 'empty', mine ? 'mine' : '', selected ? 'sel' : '', locked && !mine ? 'off' : '', fit, skilled ? '' : 'nos'].join(' ');
    const control = mine
        ? `<span class="trk-ok" title="משובץ/ת">${CHECK_SVG}</span>`
        : `<input type="checkbox" data-action="admin-trk-ws" data-key="${esc(key)}" ${selected ? 'checked' : ''} ${locked ? 'disabled' : ''} aria-label="בחירת ${esc(ws.name)}">`;
    const fitText = { fit: 'מתאים להגשה', part: 'מתאים חלקית להגשה' }[fit] || '';
    const title = [ws.name, ws.times.join(', '), `${ws.people} נרשמו`, staff.length ? `צוות: ${staff.join(', ')}` : 'ללא צוות', skilled ? '' : 'ללא הכשרה',
        fitText ? `${fitText} (${slotLabel(ws.sub)} ${ws.sub.startTime}–${ws.sub.endTime})` : ''].filter(Boolean).join('\n');
    const studio = studioStaffLine(d, dateKey, ws.typeId);
    return `<label class="${cls}" style="--c:${col}" title="${esc(title)}">
        <span class="trk-ws-top">${control}<span class="nm">${esc(ws.name)}</span><span class="pp">${ws.people}</span></span>
        <span class="trk-ws-staff ${staff.length ? '' : 'none'}">${ws.times[0] ? `${esc(ws.times[0])} · ` : ''}${staff.length ? esc(staff.join(', ')) : 'ללא צוות'}</span>
        ${studio ? `<span class="trk-ws-staff">${esc(studio)}</span>` : ''}
    </label>${d.permissions?.manageScheduling && !locked ? renderStudioAddButton(dateKey, ws.typeId) : ''}`;
}

const CHECK_SVG = '<svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true"><path d="M3 8.5l3 3 7-7" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';

function renderSubChip(s, showSlot) {
    const hours = `${s.startTime}–${s.endTime}`;
    const tip = `${slotLabel(s)} ${hours} · ${SUB_LABEL[s.status] || s.status}${s.byManager ? ' · ע״י מנהל/ת' : ''}`;
    const label = showSlot ? `<b>${esc(slotLabel(s))}</b>` : '';
    return `<div class="trk-sub ${SUB_CLASS[s.status] || ''} ${s.byManager ? 'mgr' : ''} ${showSlot ? 'named' : ''}" title="${esc(tip)}">${label}<span class="hrs" dir="ltr">${esc(hours)}</span></div>`;
}

function renderDay(ce, d, emp, dateKey, ctx) {
    const { subs, own, vac, hol, closed, past, vacApproved, workshops, locked } = dayInfo(d, emp, dateKey, ctx);
    const mode = trkState(ce).dayFilter;
    const showSlot = !!trkState(ce).showSlots;
    if ((mode === 'submitted' && !own.length) || (mode === 'notSubmitted' && own.length)) {
        return `<div class="trk-day dim"><div class="trk-dh"><span class="n">${Number(dateKey.slice(8))}</span></div></div>`;
    }
    const live = subs.filter(s => s.status !== 'REJECTED');
    const sub = live.find(s => s.status === 'SCHEDULED') || live[0] || subs[0];
    const tags = [
        vac ? `<span class="trk-tag vac ${vacApproved ? '' : 'pend'}" title="${esc(vac.notes || '')}">${vacApproved ? 'חופש' : 'בקשת חופש'}</span>` : '',
        hol?.mode === 'SHORT' ? `<span class="trk-tag short">מקוצר ${esc(hol.shortStart || '')}–${esc(hol.shortEnd || '')}</span>` : '',
        closed ? '<span class="trk-tag">סגור</span>' : '',
        hol?.name && hol.mode !== 'SHORT' && !closed ? `<span class="trk-tag">${esc(hol.name)}</span>` : '',
    ].join('');
    const idle = !sub && !vac && !workshops.length && !hol && mode !== 'notSubmitted';
    const dow = new Date(`${dateKey}T12:00:00Z`).getUTCDay();
    const cls = ['trk-day', past ? 'past' : '', dateKey === ctx.today ? 'today' : '', sub && sub.status !== 'REJECTED' ? `has-sub ${SUB_CLASS[sub.status] || ''}` : '', vacApproved ? 'vac' : '', closed ? 'closed' : '', idle ? 'idle' : ''].join(' ');
    return `<div class="${cls}">
        <div class="trk-dh"><span class="n">${Number(dateKey.slice(8))}</span><span class="w">יום ${DOW[dow]}</span>${tags}</div>
        ${subs.map(s => renderSubChip(s, showSlot)).join('')}
        ${mode === 'notSubmitted' && !past && !closed && !vacApproved ? '<div class="trk-nosub">לא הוגש</div>' : ''}
        ${renderStudioChips(d, emp, dateKey, !!d.permissions?.manageScheduling, trkState(ce))}
        ${workshops.map(ws => renderWorkshop(ce, d, emp, dateKey, ws, { locked })).join('')}
    </div>`;
}

/** Pending (unsaved) assignments of all employees, saved and notified together. */
export function renderAssignBar(ce, d) {
    const st = trkState(ce);
    const items = [
        ...[...st.sel].map(([key, x]) => ({ ...x, kind: 'workshop', key })),
        ...st.studioDraft.map(x => ({ ...x, kind: 'studio', key: x.id })),
    ].sort((a, b) => a.dateKey.localeCompare(b.dateKey));
    if (!items.length) return '<div class="trk-bar" id="trkBar" hidden></div>';
    const byId = Object.fromEntries((d.employees || []).map(e => [e.id, e]));
    const people = new Set(items.map(x => x.employeeId)).size;
    const rows = items.map(x => `<li><span><b>${esc(byId[x.employeeId]?.displayName || '')}</b> · ${x.dateKey.slice(8)}/${x.dateKey.slice(5, 7)} · ${esc(x.label)}</span>
        <button type="button" data-action="admin-trk-draft-del" data-kind="${x.kind}" data-key="${esc(x.key)}" aria-label="הסרה מהרשימה">✕</button></li>`).join('');
    return `<div class="trk-bar" id="trkBar">
        <span><b>${items.length}</b> שיבוצים ממתינים${people > 1 ? ` · ${people} עובדים` : ''} (טרם נשמרו)</span><span class="sp"></span>
        <label><input type="checkbox" data-action="admin-trk-notify" ${st.notify ? 'checked' : ''}> שליחת וואטסאפ</label>
        <button type="button" class="epa-btn primary" data-action="admin-trk-save">${st.notify ? 'שמירה ושליחה' : 'שמירה'}</button>
        <button type="button" class="epa-btn" data-action="admin-trk-clear">ניקוי</button>
        <ul>${rows}</ul>
    </div>`;
}

/** Segmented filter; opts = [value, label, count]. */
function renderSeg(action, value, opts) {
    return `<div class="trk-seg" role="tablist">${opts.map(([v, l, n]) =>
        `<button type="button" class="${value === v ? 'active' : ''}" data-action="${action}" data-val="${v}">${l}<span class="c">${n}</span></button>`).join('')}</div>`;
}

function renderPanel(ce, d, t, emp) {
    const st = trkState(ce);
    const { lead, keys } = monthKeys(d.monthKey);
    const ctx = empContext(d, emp);
    const canAssign = !!d.permissions?.manageScheduling;
    const blanks = Array.from({ length: lead }, () => '<div class="trk-day blank"></div>').join('');
    const subDays = new Set(ownRows(ctx.subs).map(s => s.date)).size;
    const fits = canAssign ? fitKeys(d, emp).filter(k => !st.sel.has(`${emp.id}|${k}`)) : [];
    return `<div class="trk-panel">
        <div class="trk-panel-head">
            <h4>${esc(emp.displayName)} <span>${t.submitted}/${t.required} משמרות</span></h4>
            ${renderSeg('admin-trk-day-filter', st.dayFilter, [['', 'כל הימים', keys.length], ['submitted', 'הוגש', subDays], ['notSubmitted', 'לא הוגש', keys.length - subDays]])}
            <span class="sp"></span>
            ${fits.length ? `<button type="button" class="epa-btn primary" data-action="admin-trk-mark-fit" title="סימון הסדנאות שבשעות שהעובד/ת הגיש/ה">סימון מתאימים (${fits.length})</button>` : ''}
            ${!t.met && canAssign ? `<button type="button" class="epa-btn" data-action="admin-nudge" data-emp="${esc(emp.id)}">תזכורת</button>` : ''}
        </div>
        <div class="trk-legend">
            <span><i class="lg-sub"></i>הוגש</span>
            <span><i class="lg-sch"></i>משובץ</span>
            <span><i class="lg-fit"></i>מתאים להגשה</span>
        </div>
        <div class="trk-cal">
            ${DOW.map(n => `<div class="trk-dow">${n}</div>`).join('')}
            ${blanks}${keys.map(k => renderDay(ce, d, emp, k, ctx)).join('')}
        </div>
    </div>`;
}

function renderRow(ce, d, t, emp, open) {
    const pct = pctOf(t);
    const wk = t.weekend || {};
    const personal = emp?.minShiftsPerWeek != null;
    const goal = personal ? `יעד אישי: ${emp.minShiftsPerWeek} בשבוע` : `יעד: ${d.settings?.defaultMinShiftsPerWeek ?? '—'} בשבוע`;
    return `<button type="button" class="trk-row ${open ? 'open' : ''}" data-action="admin-trk-emp" data-emp="${esc(t.employeeId)}" aria-expanded="${open}" title="${esc(goal)}">
        <span class="trk-name"><span class="trk-dot" style="background:${esc(emp?.color || '#94a3b8')}"></span><span>${esc(t.name)}</span></span>
        <span class="trk-meter"><span class="trk-fill ${level(pct)}" style="width:${pct}%"></span></span>
        <span class="trk-num"><b>${pct}%</b> · ${t.submitted}/${t.required}</span>
        <span class="trk-wk ${wk.met === false ? 'miss' : ''}">שישי ${wk.fridays?.submitted ?? 0}/${wk.fridays?.required ?? 0} · שבת ${wk.saturdays?.submitted ?? 0}/${wk.saturdays?.required ?? 0}</span>
        <span class="trk-chev">${open ? '▴' : '▾'}</span>
    </button>`;
}

/** `parts.monthControls` / `parts.submissionsTable` come from the admin module (shared widgets). */
export function renderTracker(ce, d, parts) {
    const st = trkState(ce);
    if (st.studio && !st.studio.dateKey.startsWith(d.monthKey)) st.studio = null;
    const tracker = d.tracker || [];
    const byId = Object.fromEntries((d.employees || []).map(e => [e.id, e]));
    const met = tracker.filter(t => t.met).length;
    const avg = tracker.length ? Math.round(tracker.reduce((s, t) => s + pctOf(t), 0) / tracker.length) : 0;
    const subsCount = (d.submissions || []).filter(s => s.status !== 'REJECTED').length;
    const submitters = new Set(ownRows(d.submissions || []).map(s => s.employeeId));
    const withSubs = tracker.filter(t => submitters.has(t.employeeId)).length;
    const shown = tracker.filter(t => !st.empFilter || (st.empFilter === 'submitted') === submitters.has(t.employeeId));
    const rows = shown.map(t => {
        const emp = byId[t.employeeId];
        const open = st.empId === t.employeeId && !!emp;
        return `${renderRow(ce, d, t, emp, open)}${open ? renderPanel(ce, d, t, emp) : ''}`;
    }).join('');
    return `<div class="epa-page-head trk-head"><div><h2>מעקב הגשות</h2></div>${parts.monthControls}<div></div></div>
        <div class="trk">
            <div class="trk-stats">
                <div class="trk-stat"><b>${met}/${tracker.length}</b><span>עמדו ביעד</span></div>
                <div class="trk-stat"><b>${avg}%</b><span>ממוצע הגשה</span></div>
                <div class="trk-stat"><b>${subsCount}</b><span>הגשות</span></div>
            </div>
            <div class="trk-filter">
                ${renderSeg('admin-trk-emp-filter', st.empFilter, [['', 'כל העובדים', tracker.length], ['submitted', 'הגישו', withSubs], ['notSubmitted', 'לא הגישו', tracker.length - withSubs]])}
                <label class="trk-switch"><input type="checkbox" data-action="admin-trk-slots" ${st.showSlots ? 'checked' : ''}>בוקר / צהריים / ערב</label>
            </div>
            <div class="trk-list">${rows || `<div class="ep-empty">${st.empFilter ? 'אין עובדים בסינון זה' : 'אין עובדים פעילים'}</div>`}</div>
            ${d.permissions?.manageScheduling ? `<div class="trk-dock">${renderStudioBar(d, byId[st.empId], st)}${renderAssignBar(ce, d)}</div>` : ''}
            <div class="trk-more">
                <button type="button" class="epa-accordion-toggle" data-action="admin-trk-table">
                    <span>טבלת כל ההגשות</span><span class="epa-accordion-arrow">${st.tableOpen ? '▲' : '▼'}</span>
                </button>
                ${st.tableOpen ? `<div class="trk-more-body">${parts.submissionsTable()}</div>` : ''}
            </div>
        </div>`;
}
