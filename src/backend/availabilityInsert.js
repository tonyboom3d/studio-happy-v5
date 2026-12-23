/** Inserts validated availability shifts + runs auto-approve. Internal module, no web methods. */
import wixData from 'wix-data';
import { SUBMISSION_STATUS, toDateKey, shiftHours } from 'backend/availabilityRules.js';
import { buildBoard, resolvePlacement, runScheduling } from 'backend/schedulingEngine.js';
import { getRoleSkillWorkshopIds, refId } from 'backend/staffRoles.js';

const SA = { suppressAuth: true };

export async function insertAvailabilityShifts(roleRow, settings, shifts) {
    if (!shifts.length) return { inserted: 0, standby: 0, placements: {}, autoApproved: [], dates: [] };

    // OPEN/FREE day → SUBMITTED, skill-matched-but-full → STANDBY.
    const dates = shifts.map(s => s.date).sort();
    const board = await buildBoard(dates[0], dates[dates.length - 1], { consistent: true });
    const mySkills = getRoleSkillWorkshopIds(roleRow);

    const placements = {};
    for (const shift of shifts) {
        placements[shift.date] = resolvePlacement(board.days[shift.date], mySkills) || SUBMISSION_STATUS.SUBMITTED;
    }

    const staffId = refId(roleRow.connectedStaff);
    let standby = 0;
    const insertedIds = [];
    for (const shift of shifts) {
        // Stored at UTC noon so the calendar day is stable in Israel time.
        const row = await wixData.insert('AvailabilitySubmissions', {
            employeeId: roleRow._id,
            staffId,
            date: new Date(`${shift.date}T12:00:00Z`),
            startTime: shift.startTime,
            endTime: shift.endTime,
            hours: shiftHours(shift.startTime, shift.endTime),
            status: placements[shift.date],
            monthKey: shift.date.slice(0, 7),
            managerOverride: false,
            workType: 'WORKSHOP',
            notes: shift.notes || '',
            autoApproved: false,
        }, SA);
        insertedIds.push(row._id);
        if (placements[shift.date] === SUBMISSION_STATUS.STANDBY) standby++;
    }

    // Auto-approve: only workshop types with active customers and a skill match get scheduled.
    const autoApproved = [];
    if (settings.autoApproveShifts !== false) {
        await runScheduling(dates[0], dates[dates.length - 1]).catch(err =>
            console.error('[availabilityInsert] post-submit runScheduling failed:', err?.message || err));

        const refreshed = await wixData.query('AvailabilitySubmissions')
            .hasSome('_id', insertedIds)
            .eq('status', SUBMISSION_STATUS.SCHEDULED)
            .find(SA).catch(() => ({ items: [] }));
        if (refreshed.items?.length) {
            const assignments = await wixData.query('ShiftAssignments')
                .hasSome('submissionId', refreshed.items.map(r => r._id))
                .find(SA).catch(() => ({ items: [] }));
            const workshopBySubmissionId = {};
            for (const a of (assignments.items || [])) workshopBySubmissionId[a.submissionId] = a.workshopName;

            for (const row of refreshed.items) {
                await wixData.update('AvailabilitySubmissions', { ...row, autoApproved: true }, SA).catch(() => null);
                autoApproved.push({
                    id: row._id,
                    date: toDateKey(row.date),
                    workshopName: workshopBySubmissionId[row._id] || 'סדנה',
                });
            }
        }
    }

    return { inserted: insertedIds.length, standby, placements, autoApproved, dates };
}
