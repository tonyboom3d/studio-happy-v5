/**
 * Studio-job assignments (עבודות סטודיו) — data helpers shared by
 * studioJobsService.web.js, the calendar/employee payloads and cancel flows.
 * Rows live in StudioJobAssignments (admin-only); never in ShiftAssignments,
 * so they don't affect instructor counts, swaps or capacity.
 */
import wixData from 'wix-data';

const SA = { suppressAuth: true };

export const STUDIO_JOB_COLLECTION = 'StudioJobAssignments';
export const STUDIO_JOB_TYPES = ['STUDIO', 'WOOL'];
export const STUDIO_JOB_LABELS = { STUDIO: 'עבודת סטודיו כללי', WOOL: 'גלגול צמר' };
export const STUDIO_TIMINGS = ['BEFORE', 'AFTER'];
export const STUDIO_TIMING_LABELS = { BEFORE: 'לפני הסדנה', AFTER: 'אחרי הסדנה' };
export const STUDIO_SUBMISSION_NOTE = 'שיבוץ עבודת סטודיו על ידי מנהל/ת';

export function mapStudioJob(item) {
    return {
        id: item._id,
        dateKey: item.dateKey,
        employeeId: item.employeeId,
        workshopTypeId: item.workshopTypeId || '',
        workshopName: item.workshopName || '',
        sessionStart: item.sessionStart || '',
        jobType: item.jobType,
        jobLabel: STUDIO_JOB_LABELS[item.jobType] || 'עבודת סטודיו',
        timing: item.timing,
        timingLabel: STUDIO_TIMING_LABELS[item.timing] || '',
        startTime: item.startTime || '',
        endTime: item.endTime || '',
        submissionId: item.submissionId || '',
    };
}

function monthKeysBetween(fromKey, toKey) {
    const out = [];
    let [y, m] = fromKey.slice(0, 7).split('-').map(Number);
    const [ty, tm] = toKey.slice(0, 7).split('-').map(Number);
    while (y < ty || (y === ty && m <= tm)) {
        out.push(`${y}-${String(m).padStart(2, '0')}`);
        m += 1;
        if (m > 12) { m = 1; y += 1; }
        if (out.length > 24) break;
    }
    return out;
}

/** All studio jobs in [fromKey, toKey] (YYYY-MM-DD), mapped for clients. */
export async function loadStudioJobs(fromKey, toKey) {
    const months = monthKeysBetween(fromKey, toKey);
    const res = await wixData.query(STUDIO_JOB_COLLECTION)
        .hasSome('monthKey', months)
        .limit(1000)
        .find(SA)
        .catch(() => ({ items: [] }));
    return (res.items || [])
        .filter(i => i.dateKey >= fromKey && i.dateKey <= toKey)
        .map(mapStudioJob);
}

/** One employee's studio jobs, optionally from a date onward. */
export async function loadStudioJobsForEmployee(employeeId, fromKey = '') {
    const res = await wixData.query(STUDIO_JOB_COLLECTION)
        .eq('employeeId', employeeId)
        .limit(1000)
        .find(SA)
        .catch(() => ({ items: [] }));
    return (res.items || [])
        .filter(i => !fromKey || i.dateKey >= fromKey)
        .map(mapStudioJob);
}

/** Raw rows for one employee on one day. */
export async function loadDayStudioJobRows(employeeId, dateKey) {
    const res = await wixData.query(STUDIO_JOB_COLLECTION)
        .eq('employeeId', employeeId)
        .eq('dateKey', dateKey)
        .limit(50)
        .find(SA)
        .catch(() => ({ items: [] }));
    return res.items || [];
}

export async function hasStudioJobs(employeeId, dateKey) {
    return (await loadDayStudioJobRows(employeeId, dateKey)).length > 0;
}
