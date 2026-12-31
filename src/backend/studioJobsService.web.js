/**
 * Studio-job assignment web methods (calendar manager only, `manageScheduling`).
 * A job = an employee doing "עבודת סטודיו כללי" / "גלגול צמר" before or after
 * a workshop session, optionally without running that workshop.
 */
import wixData from 'wix-data';
import { Permissions, webMethod } from 'wix-web-module';
import { assertEmployeeAccess, refId } from 'backend/staffRoles.js';
import { SUBMISSION_STATUS, DEFAULT_WORK_TYPE } from 'backend/availabilityRules.js';
import {
    buildBoard,
    canonicalSessionKey,
    employeesForSession,
    publishSchedulingUpdate,
    ASSIGNMENT_STATUS,
} from 'backend/schedulingEngine.js';
import { loadVacationsForEmployee } from 'backend/vacations.js';
import { enqueueNotification, flushOutbox, PRIORITY } from 'backend/notificationOutbox.js';
import {
    STUDIO_JOB_COLLECTION,
    STUDIO_JOB_TYPES,
    STUDIO_JOB_LABELS,
    STUDIO_TIMINGS,
    STUDIO_SUBMISSION_NOTE,
    loadDayStudioJobRows,
} from 'backend/studioJobs.js';

const SA = { suppressAuth: true };
const PORTAL_URL = 'https://www.studiohappy.art/employee-portal';
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const hmFmt = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Jerusalem', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const toMin = (hm) => { const [h, m] = String(hm).split(':').map(Number); return h * 60 + m; };
const isoToMin = (iso) => (iso ? toMin(hmFmt.format(new Date(iso))) : null);

function dayLabel(dateKey) {
    const [y, m, d] = dateKey.split('-').map(Number);
    const dow = new Intl.DateTimeFormat('he-IL', { weekday: 'long' }).format(new Date(Date.UTC(y, m - 1, d)));
    return { dow, date: `${d}.${m}.${y}` };
}

/** Name of a workshop the employee runs that day in a time range overlapping the job, else null. */
async function findOverlap(dateKey, employeeId, startMin, endMin) {
    const board = await buildBoard(dateKey, dateKey, { consistent: true });
    for (const t of Object.values(board.days[dateKey]?.types || {})) {
        for (const session of (t.sessions || [])) {
            if (!employeesForSession(t, session).includes(employeeId)) continue;
            const key = canonicalSessionKey(session);
            const s = isoToMin(session);
            const e = isoToMin(t.sessionEnds?.[key] || t.sessionEnds?.[session]) ?? (s + 60);
            if (s != null && startMin < e && s < endMin) return t.name || 'סדנה';
        }
    }
    return null;
}

async function dayHasOtherWork(employeeId, dateKey, excludeJobId) {
    const jobs = await loadDayStudioJobRows(employeeId, dateKey);
    if (jobs.some(j => j._id !== excludeJobId)) return true;
    const res = await wixData.query('ShiftAssignments')
        .eq('employeeId', employeeId)
        .eq('dateKey', dateKey)
        .ne('status', ASSIGNMENT_STATUS.CANCELLED)
        .limit(1).find(SA).catch(() => ({ items: [] }));
    return (res.items || []).length > 0;
}

/**
 * Manager assigns a studio job. `job`: { workshopTypeId, workshopName, sessionStart,
 * jobType: STUDIO|WOOL, timing: BEFORE|AFTER, startTime, endTime }. `opts`: { notify = true }.
 */
export const addStudioJob = webMethod(Permissions.SiteMember, async (dateKey, employeeId, job = {}, opts = {}) => {
    const { role } = await assertEmployeeAccess('manageScheduling');
    const jobType = String(job.jobType || '').toUpperCase();
    const timing = String(job.timing || '').toUpperCase();
    const { startTime, endTime } = job;
    if (!DATE_RE.test(dateKey || '') || !employeeId) throw new Error('BAD_REQUEST: חסרים פרטים לשיבוץ.');
    if (!STUDIO_JOB_TYPES.includes(jobType)) throw new Error('BAD_REQUEST: יש לבחור סוג עבודת סטודיו.');
    if (!STUDIO_TIMINGS.includes(timing)) throw new Error('BAD_REQUEST: יש לבחור לפני או אחרי הסדנה.');
    if (!TIME_RE.test(startTime || '') || !TIME_RE.test(endTime || '') || startTime >= endTime) {
        throw new Error('BAD_REQUEST: שעות העבודה לא תקינות (HH:MM, סיום אחרי התחלה).');
    }

    const target = await wixData.get('Dashboard_Roles', employeeId, SA).catch(() => null);
    if (!target) throw new Error('NOT_FOUND: העובד/ת לא נמצא/ה.');
    const vacations = await loadVacationsForEmployee(employeeId);
    if (vacations.some(v => v.startDate <= dateKey && dateKey <= v.endDate)) {
        throw new Error(`CONFLICT: לא ניתן לשבץ את ${target.displayName || 'העובד/ת'} בתאריך זה — יש לו/ה חופשה מאושרת ביום זה.`);
    }

    const sessionStart = canonicalSessionKey(job.sessionStart) || '';
    const workshopTypeId = job.workshopTypeId || '';
    const existingJobs = await loadDayStudioJobRows(employeeId, dateKey);
    if (existingJobs.some(j => j.workshopTypeId === workshopTypeId && (j.sessionStart || '') === sessionStart
        && j.jobType === jobType && j.timing === timing)) {
        throw new Error('CONFLICT: העובד/ת כבר משובץ/ת לעבודה זו.');
    }

    const warnName = await findOverlap(dateKey, employeeId, toMin(startTime), toMin(endTime)).catch(() => null);
    const warning = warnName ? `${target.displayName || 'העובד/ת'} משובץ/ת גם ל${warnName} בשעות חופפות.` : null;

    // Day shift (submission): reuse the existing one; only studio-created shifts follow the job's hours.
    const dayRows = (await wixData.query('AvailabilitySubmissions')
        .eq('employeeId', employeeId)
        .between('date', new Date(`${dateKey}T00:00:00Z`), new Date(`${dateKey}T23:59:59Z`))
        .limit(20).find(SA).catch(() => ({ items: [] }))).items || [];
    let sub = dayRows.find(r => r.status === SUBMISSION_STATUS.SCHEDULED) || dayRows[0] || null;
    let createdSubmission = false;
    let prevStatus = '';
    if (sub) {
        if (sub.status !== SUBMISSION_STATUS.SCHEDULED) {
            prevStatus = sub.status;
            sub = await wixData.update('AvailabilitySubmissions', { ...sub, status: SUBMISSION_STATUS.SCHEDULED, managerOverride: true }, SA);
        } else if (sub.studioOnly) {
            const start = sub.startTime && sub.startTime < startTime ? sub.startTime : startTime;
            const end = sub.endTime && sub.endTime > endTime ? sub.endTime : endTime;
            if (start !== sub.startTime || end !== sub.endTime) {
                sub = await wixData.update('AvailabilitySubmissions', { ...sub, startTime: start, endTime: end }, SA);
            }
        }
    } else {
        sub = await wixData.insert('AvailabilitySubmissions', {
            employeeId,
            staffId: refId(target.connectedStaff),
            date: new Date(`${dateKey}T12:00:00Z`),
            startTime,
            endTime,
            status: SUBMISSION_STATUS.SCHEDULED,
            monthKey: dateKey.slice(0, 7),
            managerOverride: true,
            studioOnly: true,
            workType: DEFAULT_WORK_TYPE,
            submittedByName: role.displayName || 'מנהל/ת',
            notes: STUDIO_SUBMISSION_NOTE,
        }, SA);
        createdSubmission = true;
    }

    const row = await wixData.insert(STUDIO_JOB_COLLECTION, {
        dateKey,
        monthKey: dateKey.slice(0, 7),
        employeeId,
        workshopTypeId,
        workshopName: job.workshopName || '',
        sessionStart,
        jobType,
        timing,
        startTime,
        endTime,
        submissionId: sub._id,
        createdSubmission,
        prevStatus,
    }, SA);

    await publishSchedulingUpdate('studio-job', { dateKey });

    if (opts.notify !== false && target.phone) {
        const { dow, date } = dayLabel(dateKey);
        const label = STUDIO_JOB_LABELS[jobType];
        await enqueueNotification({
            actionKey: 'employee_shift_assigned',
            recipientId: target._id,
            recipientPhone: target.phone,
            priority: PRIORITY.NORMAL,
            entityKey: `studiojob:${row._id}`,
            digest: { line: `${dow}, ${date} — ${label} (${startTime}–${endTime})`, kind: 'assigned' },
            vars: { displayName: target.displayName || '', detail: `ל${label} (${startTime}–${endTime}) `, dow, date, portalLink: PORTAL_URL },
        });
        if (!opts.deferFlush) {
            await flushOutbox({ force: true }).catch(err => console.error('[studioJobs] flushOutbox failed:', err?.message || err));
        }
    }
    return { ok: true, id: row._id, warning };
});

/** Manager removes a studio job. `opts`: { notify = true } (sent only if the employee has nothing else that day). */
export const removeStudioJob = webMethod(Permissions.SiteMember, async (jobId, opts = {}) => {
    await assertEmployeeAccess('manageScheduling');
    if (!jobId) throw new Error('BAD_REQUEST: חסר מזהה עבודה.');
    const row = await wixData.get(STUDIO_JOB_COLLECTION, jobId, SA).catch(() => null);
    if (!row) throw new Error('NOT_FOUND: העבודה לא נמצאה.');

    await wixData.remove(STUDIO_JOB_COLLECTION, jobId, SA);
    const { dateKey, employeeId } = row;
    const stillWorking = await dayHasOtherWork(employeeId, dateKey, jobId);

    if (!stillWorking && row.submissionId) {
        const sub = await wixData.get('AvailabilitySubmissions', row.submissionId, SA).catch(() => null);
        if (sub) {
            if (row.createdSubmission) {
                await wixData.remove('AvailabilitySubmissions', sub._id, SA);
            } else if (row.prevStatus && sub.status === SUBMISSION_STATUS.SCHEDULED) {
                await wixData.update('AvailabilitySubmissions', { ...sub, status: row.prevStatus }, SA);
            }
        }
    }

    await publishSchedulingUpdate('studio-job', { dateKey });

    if (opts.notify !== false && !stillWorking) {
        const target = await wixData.get('Dashboard_Roles', employeeId, SA).catch(() => null);
        if (target?.phone) {
            const { dow, date } = dayLabel(dateKey);
            await enqueueNotification({
                actionKey: 'employee_shift_cancelled',
                recipientId: target._id,
                recipientPhone: target.phone,
                priority: PRIORITY.NORMAL,
                entityKey: `studiojob:${jobId}`,
                digest: { line: `${dow}, ${date}`, kind: 'cancelled' },
                vars: { displayName: target.displayName || '', dow, date, portalLink: PORTAL_URL },
            });
            await flushOutbox({ force: true }).catch(err => console.error('[studioJobs] flushOutbox failed:', err?.message || err));
        }
    }
    return { ok: true };
});
