import { trkState, renderAssignBar, fitKeys, selectionItems, dayWorkshops } from './trackerView.js';
import { handleStudioClick, handleStudioChange, staleCalendar } from './trackerStudio.js';

/** Adds one `dateKey|typeId` of an employee to the pending list. */
function addToDraft(st, d, emp, dayKey) {
    const [dateKey, typeId] = dayKey.split('|');
    const ws = dayWorkshops(d, dateKey).find(w => w.typeId === typeId);
    const [item] = selectionItems(d, emp, [dayKey]);
    st.sel.set(`${emp.id}|${dayKey}`, {
        employeeId: emp.id, dateKey, typeId, submissionId: item?.submissionId || '',
        label: [ws?.name, ws?.times[0]].filter(Boolean).join(' '),
    });
}

/** Save payload: one item per employee+date+submission, workshops before studio jobs. */
function draftItems(st) {
    const groups = {};
    for (const [key, x] of st.sel) {
        const g = `${x.employeeId}|${x.dateKey}|${x.submissionId}`;
        if (!groups[g]) groups[g] = { kind: 'workshop', employeeId: x.employeeId, dateKey: x.dateKey, workshopTypeIds: [], keys: [], ...(x.submissionId ? { submissionId: x.submissionId } : {}) };
        groups[g].workshopTypeIds.push(x.typeId);
        groups[g].keys.push(key);
    }
    const byDate = (a, b) => a.dateKey.localeCompare(b.dateKey);
    return [
        ...Object.values(groups).sort(byDate),
        ...st.studioDraft.map(x => ({ kind: 'studio', employeeId: x.employeeId, dateKey: x.dateKey, job: x.job, keys: [x.id] })).sort(byDate),
    ];
}

/** Keeps only what failed to save. */
export function handleTrackerResult(ce, result) {
    if (result.type !== 'adminSaveDraft') return;
    const st = trkState(ce);
    const saved = new Set(result.savedKeys || []);
    for (const key of saved) st.sel.delete(key);
    st.studioDraft = st.studioDraft.filter(x => !saved.has(x.id));
}

/** Repaints only the selection bar (checkbox state is already live in the DOM). */
function paintBar(ce) {
    const bar = ce.querySelector('#trkBar');
    if (!bar) { ce.render(); return; }
    bar.outerHTML = renderAssignBar(ce, ce._adminData);
}

export function handleTrackerClick(ce, action, target) {
    if (!action.startsWith('admin-trk-')) return false;
    const st = trkState(ce);
    const d = ce._adminData;
    if (action.startsWith('admin-trk-sj-')) return handleStudioClick(ce, action, target, st);
    switch (action) {
        case 'admin-trk-emp': {
            const id = target.dataset.emp;
            if (st.empId !== id) st.studio = null;
            st.empId = st.empId === id ? null : id;
            ce.render();
            return true;
        }
        case 'admin-trk-table':
            st.tableOpen = !st.tableOpen;
            ce.render();
            return true;
        case 'admin-trk-clear':
            st.sel.clear();
            st.studioDraft = [];
            ce.render();
            return true;
        case 'admin-trk-draft-del':
            if (target.dataset.kind === 'studio') st.studioDraft = st.studioDraft.filter(x => x.id !== target.dataset.key);
            else st.sel.delete(target.dataset.key);
            ce.render();
            return true;
        case 'admin-trk-save': {
            if (!d?.permissions?.manageScheduling) return true;
            const items = draftItems(st);
            if (!items.length) return true;
            st.studio = null;
            staleCalendar(ce);
            ce._startBusy('שומר שיבוצים…');
            ce._dispatch('adminSaveDraft', { items, notify: st.notify });
            return true;
        }
        case 'admin-trk-mark-fit': {
            const emp = (d?.employees || []).find(e => e.id === st.empId);
            if (!emp) return true;
            for (const k of fitKeys(d, emp)) addToDraft(st, d, emp, k);
            ce.render();
            return true;
        }
        case 'admin-trk-day-filter':
            st.dayFilter = target.dataset.val || '';
            ce.render();
            return true;
        case 'admin-trk-emp-filter':
            st.empFilter = target.dataset.val || '';
            ce.render();
            return true;
        case 'admin-trk-ws':
        case 'admin-trk-notify':
            return true; // handled on change
        default:
            return false;
    }
}

export function handleTrackerChange(ce, input) {
    const action = input?.dataset?.action;
    if (!action?.startsWith('admin-trk-')) return false;
    const st = trkState(ce);
    if (action === 'admin-trk-sj-field') return handleStudioChange(ce, input, st);
    if (action === 'admin-trk-ws') {
        const key = input.dataset.key;
        const d = ce._adminData;
        const emp = (d?.employees || []).find(e => e.id === st.empId);
        if (input.checked && emp) addToDraft(st, d, emp, key.slice(key.indexOf('|') + 1));
        else st.sel.delete(key);
        input.closest('.trk-ws')?.classList.toggle('sel', input.checked);
        paintBar(ce);
        return true;
    }
    if (action === 'admin-trk-notify') {
        st.notify = !!input.checked;
        paintBar(ce);
        return true;
    }
    if (action === 'admin-trk-slots') {
        st.showSlots = !!input.checked;
        ce.render();
        return true;
    }
    return false;
}
