/**
 * Below-quota submissions awaiting manager approval. Internal module, no web methods.
 * Shifts stay here (not in AvailabilitySubmissions) until approved.
 *
 * CMS collection `AvailabilityRequests` (all Text): employeeId, monthKeys, shifts (JSON),
 * dayOffDates (JSON), missing (JSON), status (PENDING|APPROVED|REJECTED|CLOSED),
 * managerComment, decidedAt.
 */
import wixData from 'wix-data';
import { toDateKey, toMonthKey } from 'backend/availabilityRules.js';
import { loadSettings, publishSchedulingUpdate } from 'backend/schedulingEngine.js';
import { loadRoleWithSkills } from 'backend/staffRoles.js';
import { insertAvailabilityShifts } from 'backend/availabilityInsert.js';
import {
    saveVacation, decideVacationRequest, loadVacationHistoryForEmployee, VACATION_STATUS, VACATION_SOURCE,
} from 'backend/vacations.js';
import { sendEmployeeTemplateMessage } from 'backend/employeeTemplates.js';
import { enqueueManagerNotification } from 'backend/notificationOutbox.js';

const COLLECTION = 'AvailabilityRequests';
const SA = { suppressAuth: true };
const SAC = { suppressAuth: true, consistentRead: true };

export const REQUEST_STATUS = { PENDING: 'PENDING', APPROVED: 'APPROVED', REJECTED: 'REJECTED', CLOSED: 'CLOSED' };

const parse = (v) => { try { return JSON.parse(v || '[]'); } catch (_) { return []; } };

function mapRequest(row) {
    return {
        id: row._id,
        employeeId: row.employeeId,
        monthKeys: String(row.monthKeys || '').split(',').filter(Boolean),
        shifts: parse(row.shifts),
        dayOffDates: parse(row.dayOffDates),
        missing: parse(row.missing),
        status: row.status,
        managerComment: row.managerComment || '',
    };
}

export async function loadEmployeeRequests(employeeId) {
    const result = await wixData.query(COLLECTION)
        .eq('employeeId', employeeId)
        .descending('_createdDate')
        .limit(100).find(SAC).catch(() => ({ items: [] }));
    return (result.items || []).map(mapRequest);
}

export async function listPendingRequests() {
    const result = await wixData.query(COLLECTION)
        .eq('status', REQUEST_STATUS.PENDING)
        .ascending('_createdDate')
        .limit(200).find(SAC).catch(() => ({ items: [] }));
    return (result.items || []).map(mapRequest);
}

export async function createRequest(roleRow, { monthKeys, shifts, dayOffDates, missing }) {
    const row = await wixData.insert(COLLECTION, {
        employeeId: roleRow._id,
        monthKeys: monthKeys.join(','),
        shifts: JSON.stringify(shifts),
        dayOffDates: JSON.stringify(dayOffDates),
        missing: JSON.stringify(missing),
        status: REQUEST_STATUS.PENDING,
        managerComment: '',
        decidedAt: '',
    }, SA);
    await enqueueManagerNotification('manager_availability_approval', {
        employeeName: roleRow.displayName || '',
        monthKey: monthLabel(monthKeys.join(',')),
    }, { entityKey: `availreq:${row._id}` }).catch(err =>
        console.error('[availabilityRequests] manager notify failed:', err?.message || err));
    return mapRequest(row);
}

/** Marks rejected requests as handled once the employee resubmits those months. */
export async function closeRejectedRequests(requests, monthKeys) {
    for (const r of requests) {
        if (r.status !== REQUEST_STATUS.REJECTED || !r.monthKeys.some(m => monthKeys.includes(m))) continue;
        const row = await wixData.get(COLLECTION, r.id, SAC).catch(() => null);
        if (row) await wixData.update(COLLECTION, { ...row, status: REQUEST_STATUS.CLOSED }, SA);
    }
}

/** Decides existing PENDING vacation rows; on approval also creates the missing ones. */
async function decideDaysOff(employeeId, dates, approve, comment) {
    const history = await loadVacationHistoryForEmployee(employeeId);
    for (const date of dates) {
        const pending = history.find(v => v.status === VACATION_STATUS.PENDING && v.startDate === date);
        const task = pending
            ? decideVacationRequest(pending.id, approve, comment)
            : approve && saveVacation({ employeeId, startDate: date, endDate: date, notes: 'אושר עם הגשת זמינות' });
        if (task) await task.catch(err => console.warn('[availabilityRequests] vacation skipped:', err?.message || err));
    }
}

const monthLabel = (monthKeys) => String(monthKeys || '').split(',')
    .map(k => k.split('-').reverse().join('/')).join(', ');

/** WhatsApp for a regular (quota already met) day-off request. */
export async function notifyVacationDecision(vacation, approve) {
    if (vacation?.source !== VACATION_SOURCE.EMPLOYEE) return false;
    const roleRow = await wixData.get('Dashboard_Roles', vacation.employeeId, SA);
    return sendEmployeeTemplateMessage(
        approve ? 'employee_vacation_approved' : 'employee_vacation_rejected',
        roleRow?.phone,
        {
            displayName: roleRow?.displayName || '',
            date: vacation.startDate.split('-').reverse().join('.'),
            commentLine: vacation.managerComment || 'ללא',
        },
    );
}

async function applyApproval(roleRow, request) {
    const todayKey = toDateKey(new Date());
    const existing = await wixData.query('AvailabilitySubmissions')
        .eq('employeeId', roleRow._id)
        .ge('date', new Date(`${toMonthKey(new Date())}-01T00:00:00Z`))
        .limit(1000).find(SAC);
    const taken = new Set(existing.items.filter(i => i.status !== 'REJECTED').map(i => toDateKey(i.date)));
    const shifts = request.shifts.filter(s => s.date > todayKey && !taken.has(s.date));
    const [settings, role] = await Promise.all([loadSettings(), loadRoleWithSkills(roleRow)]);
    return insertAvailabilityShifts(role, settings, shifts);
}

export async function decideRequest(requestId, approve, managerComment = '') {
    const row = await wixData.get(COLLECTION, requestId, SAC).catch(() => null);
    if (!row) throw new Error('NOT_FOUND: הבקשה לא נמצאה.');
    if (row.status !== REQUEST_STATUS.PENDING) throw new Error('CONFLICT: הבקשה כבר טופלה.');
    const roleRow = await wixData.get('Dashboard_Roles', row.employeeId, SA);

    const comment = String(managerComment || '').slice(0, 300);
    await wixData.update(COLLECTION, {
        ...row,
        status: approve ? REQUEST_STATUS.APPROVED : REQUEST_STATUS.REJECTED,
        managerComment: comment,
        decidedAt: new Date().toISOString(),
    }, SA);

    const request = mapRequest(row);
    try {
        await decideDaysOff(row.employeeId, request.dayOffDates, approve, comment);
        if (approve) await applyApproval(roleRow, request);
    } catch (err) {
        await wixData.update(COLLECTION, { ...row, status: REQUEST_STATUS.PENDING }, SA);
        throw err;
    }

    const notified = await sendEmployeeTemplateMessage(
        approve ? 'employee_availability_approved' : 'employee_availability_rejected',
        roleRow.phone,
        {
            displayName: roleRow.displayName || '',
            monthKey: monthLabel(row.monthKeys),
            commentLine: comment || 'ללא',
        },
    );
    await publishSchedulingUpdate('availability-request', { employeeId: row.employeeId });
    return { ok: true, approved: approve, notified };
}
