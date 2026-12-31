/**
 * Employee Portal backend (Module A) — availability submission + personal board.
 *
 * Access model: logged-in Wix member matched to a Dashboard_Roles row (via
 * backend/staffRoles.js) with the `submitAvailability` permission. Scheduling
 * profile fields (displayName, minShifts, rates, …) live on the same
 * Dashboard_Roles row — no separate Employee_Profiles collection.
 *
 * SECURITY: rate fields (rateStudio/rateInstruction/rateWool) and hidden
 * priorityRank are NEVER included in any payload returned to employees.
 */
import wixData from 'wix-data';
import { availabilityCalendar } from 'wix-bookings.v2';
import { Permissions, webMethod } from 'wix-web-module';
import {
    assertEmployeeAccess,
    buildPermissionsFromRole,
    extractMemberName,
    extractMemberEmail,
    getRolePermissionValue,
    refId,
    ROLE_TYPE_LABELS,
} from 'backend/staffRoles.js';
import {
    SUBMISSION_STATUS,
    toDateKey,
    toMonthKey,
    getOpenMonthKeys,
    getPeriodForDate,
    shiftHours,
    getMinShiftHours,
    getRequiredShiftsPerWeek,
    evaluateQuota,
    evaluateWeekendCompliance,
    evaluateWeekendGate,
    evaluatePeriodQuota,
    getUpcomingPeriods,
    validateSubmission,
    evaluateSubmissionGate,
    normalizeWorkType,
    WORK_TYPE_LABELS,
    SHIFT_MIN_TIME,
    SHIFT_MAX_TIME,
    validateShiftWithinShortDay,
} from 'backend/availabilityRules.js';
import {
    buildBoard,
    personalDayState,
    publishSchedulingUpdate,
    loadSettings as loadEngineSettings,
    loadWorkshopTypeMap,
    isAssignedToSession,
    OFFER_KIND,
    OFFER_STATUS,
} from 'backend/schedulingEngine.js';
import { getRoleSkillWorkshopIds, loadRoleWithSkills } from 'backend/staffRoles.js';
import { loadMyChangeRequests } from 'backend/shiftChangeRequests.js';
import { loadMySwapRequests } from 'backend/shiftSwaps.js';
import { loadVacationsForEmployee, loadVacationHistoryForEmployee, requestEmployeeDaysOff, VACATION_STATUS } from 'backend/vacations.js';
import { insertAvailabilityShifts } from 'backend/availabilityInsert.js';
import { loadEmployeeRequests, createRequest, closeRejectedRequests, REQUEST_STATUS } from 'backend/availabilityRequests.js';
import { loadAddonsCatalog } from 'backend/quoteCore.js';
import { loadStudioJobsForEmployee } from 'backend/studioJobs.js';
import { effectiveDuties, dutiesEmoji, namedDuties } from 'public/custom-elements/quote-duties/staffDuties.js';

const SA = { suppressAuth: true };
const SESSION_MATCH_TOLERANCE_MS = 5 * 60 * 1000;
// Free edit/delete window for a just-submitted (SUBMITTED) shift. After this,
// changes must go through the manager-approval request flow (shiftChangeRequests.js).
const EDIT_WINDOW_MS = 30 * 60 * 1000;

/** True while a SUBMITTED row is still inside its free-edit window. */
function isWithinEditWindow(item, now = new Date()) {
    const createdAt = item?._createdDate ? new Date(item._createdDate) : null;
    if (!createdAt || Number.isNaN(createdAt.getTime())) return false;
    return now.getTime() - createdAt.getTime() < EDIT_WINDOW_MS;
}

// ---------------------------------------------------------------------------
// Data helpers
// ---------------------------------------------------------------------------

// Settings load (incl. holidays) is shared with the engine.
const loadSettings = loadEngineSettings;

/**
 * Ensures scheduling profile fields exist on the Dashboard_Roles row.
 * New staff are seeded in events.js; this patches legacy rows on first login.
 */
async function ensureRoleProfile(role, member) {
    const staffId = refId(role.connectedStaff);
    const needsName = !role.displayName;
    const needsActive = role.active === undefined || role.active === null;

    if (!needsName && !needsActive) return role;

    const patch = { ...role };
    if (needsActive) patch.active = true;
    if (needsName) {
        let displayName = extractMemberName(member, extractMemberEmail(member));
        if (!displayName && staffId) {
            try {
                const staff = await wixData.get('Bookings/Staff', staffId, SA);
                if (staff?.name) displayName = staff.name;
            } catch (_) { /* keep fallback */ }
        }
        patch.displayName = displayName || 'עובד/ת';
    }

    const updated = await wixData.update('Dashboard_Roles', patch, SA);
    // console.log(`[employeeService] Dashboard_Roles: patched profile fields for role ${role._id}`);
    return updated;
}

/** Employee's non-rejected submissions from the start of the current month onward. */
async function loadMySubmissions(roleId, now = new Date()) {
    const currentMonth = toMonthKey(now);
    const fromDate = new Date(`${currentMonth}-01T00:00:00Z`);
    const result = await wixData.query('AvailabilitySubmissions')
        .eq('employeeId', roleId)
        .ge('date', fromDate)
        .ascending('date')
        .limit(1000)
        .find(SA)
        .catch(() => ({ items: [] }));
    return result.items || [];
}

/** Submission row → shape expected by availabilityRules. */
function toRuleRow(item) {
    return {
        status: item.status,
        dateKey: toDateKey(item.date),
        monthKey: item.monthKey || toMonthKey(item.date),
        startTime: item.startTime || '',
    };
}

function mapSubmission(item) {
    const createdAt = item._createdDate ? new Date(item._createdDate) : null;
    const editableUntil = createdAt ? new Date(createdAt.getTime() + EDIT_WINDOW_MS) : null;
    return {
        id: item._id,
        date: toDateKey(item.date),
        startTime: item.startTime || '',
        endTime: item.endTime || '',
        hours: item.hours || shiftHours(item.startTime, item.endTime) || null,
        status: item.status || SUBMISSION_STATUS.SUBMITTED,
        monthKey: item.monthKey || toMonthKey(item.date),
        managerOverride: !!item.managerOverride,
        submittedByName: item.submittedByName || '',
        notes: item.notes || '',
        workType: normalizeWorkType(item.workType),
        workTypeLabel: WORK_TYPE_LABELS[normalizeWorkType(item.workType)],
        createdAt: createdAt ? createdAt.toISOString() : null,
        // Free-edit deadline for SUBMITTED rows (30 min from submission); the
        // instant-auto-approve flag locks a row regardless of this window.
        editableUntil: item.status === SUBMISSION_STATUS.SUBMITTED && editableUntil ? editableUntil.toISOString() : null,
        autoApproved: !!item.autoApproved,
        studioOnly: !!item.studioOnly,
    };
}

async function loadWorkshopTypeNamesByServiceId() {
    const result = await wixData.query('workshops').find(SA).catch(() => ({ items: [] }));
    const map = {};
    for (const item of (result.items || [])) {
        const name = item.workshopName || 'סדנה';
        for (const sid of String(item.serviceIds || '').split(',').map(s => s.trim()).filter(Boolean)) {
            map[sid] = name;
        }
    }
    return map;
}

/** Bookings session end times keyed by serviceId — matched to orders by start tolerance. */
async function loadSessionSlotsByService(serviceIds, rangeStart, rangeEnd) {
    const slotsByService = {};
    if (!serviceIds.length) return slotsByService;

    const options = { slotsPerDay: 100 };
    await Promise.all(serviceIds.map(async (serviceId) => {
        try {
            const availability = await availabilityCalendar.queryAvailability({
                filter: {
                    serviceId,
                    startDate: rangeStart.toISOString(),
                    endDate: rangeEnd.toISOString(),
                },
            }, options);
            slotsByService[serviceId] = (availability.availabilityEntries || [])
                .map(entry => entry.slot || {})
                .filter(slot => slot.startDate && slot.endDate)
                .map(slot => ({
                    startMs: new Date(slot.startDate).getTime(),
                    endIso: new Date(slot.endDate).toISOString(),
                }));
        } catch (_) {
            slotsByService[serviceId] = [];
        }
    }));
    return slotsByService;
}

function resolveWorkshopEnd(order, slotsByService) {
    const slots = slotsByService[order.serviceId];
    if (!slots?.length || !order.workshopStart) return null;
    const orderStart = new Date(order.workshopStart).getTime();
    for (const slot of slots) {
        if (Math.abs(slot.startMs - orderStart) <= SESSION_MATCH_TOLERANCE_MS) {
            return slot.endIso;
        }
    }
    return null;
}

/** Converts a Wix media URL (wix:image://…) to a browser-displayable HTTPS thumbnail URL. */
function convertWixImageUrl(wixUrl, width = 200, height = 200, quality = 75) {
    if (!wixUrl) return null;
    const raw = String(wixUrl).trim();
    if (!raw) return null;
    if (raw.startsWith('http') || raw.startsWith('data:')) return raw;
    const match = raw.match(/wix:image:\/\/v1\/([^/]+)/);
    if (match && match[1]) {
        return `https://static.wixstatic.com/media/${match[1]}/v1/fill/w_${width},h_${height},q_${quality}/${match[1]}`;
    }
    return null;
}

function parseProductSnapshot(raw) {
    if (!raw) return null;
    if (typeof raw === 'string') {
        try { return JSON.parse(raw); } catch { return null; }
    }
    return raw;
}

/** Employee-safe sketch thumbnails (small + full-size) grouped by orderId — no status/internal fields. */
async function loadSketchImagesByOrderId(orderIds) {
    const byOrderId = {};
    if (!orderIds.length) return byOrderId;
    const result = await wixData.query('SketchSelections')
        .hasSome('orderId', orderIds)
        .limit(1000)
        .find(SA)
        .catch(() => ({ items: [] }));
    const sels = (result.items || []).filter(s => !s.cancelledAt);

    const productIds = [...new Set(sels.map(s => s.productId).filter(Boolean))];
    const productImageById = {};
    if (productIds.length) {
        const productsResult = await wixData.query('bookingProducts')
            .hasSome('_id', productIds)
            .limit(1000)
            .find(SA)
            .catch(() => ({ items: [] }));
        for (const p of (productsResult.items || [])) {
            productImageById[p._id] = String(p?.image || '').trim() || null;
        }
    }

    for (const sel of sels) {
        const snapshot = parseProductSnapshot(sel.productSnapshot);
        const candidates = [
            sel.sketchImage,
            sel.imageUrl,
            snapshot?.imageUrl,
            snapshot?.image,
            productImageById[sel.productId],
        ];
        let thumb = null, full = null;
        for (const url of candidates) {
            const converted = convertWixImageUrl(url, 220, 220, 75);
            if (converted) { thumb = converted; full = convertWixImageUrl(url, 1200, 1200, 90); break; }
        }
        if (!thumb) continue;
        if (!byOrderId[sel.orderId]) byOrderId[sel.orderId] = [];
        byOrderId[sel.orderId].push({ id: sel._id, thumb, full: full || thumb });
    }
    return byOrderId;
}

// Matches calendarBookingImport.js — orders added manually from the Wix Bookings calendar.
const CALENDAR_IMPORT_TAG = 'נוסף ידנית מיומן Wix Bookings';

/** 'calendar' (entered manually via Wix Bookings) | 'regular' (ordinary site order). */
function workshopOrderSource(order) {
    return String(order?.internalNotes || '').includes(CALENDAR_IMPORT_TAG) ? 'calendar' : 'regular';
}

/**
 * Workshop details for the employee's SCHEDULED dates: paid, non-cancelled
 * WorkshopOrders whose workshopStart falls on one of those dates.
 * Employee-safe payload: participants, customer notes, and organizer phone
 * for assigned workshop days — no internal notes or payment data.
 */
async function loadScheduledWorkshopDetails(scheduledSubmissions) {
    const dateKeys = [...new Set(scheduledSubmissions.map(s => s.date).filter(Boolean))];
    if (!dateKeys.length) return [];

    const sorted = [...dateKeys].sort();
    // Padded range (queried once), then exact per-day matching via toDateKey —
    // robust to the Israel/UTC offset without per-day boundary math.
    const rangeStart = new Date(`${sorted[0]}T00:00:00Z`);
    rangeStart.setUTCDate(rangeStart.getUTCDate() - 1);
    const rangeEnd = new Date(`${sorted[sorted.length - 1]}T23:59:59Z`);
    rangeEnd.setUTCDate(rangeEnd.getUTCDate() + 1);

    const [ordersResult, typeNamesByServiceId] = await Promise.all([
        wixData.query('WorkshopOrders')
            .eq('status', 'paid')
            .ge('workshopStart', rangeStart)
            .le('workshopStart', rangeEnd)
            .limit(1000)
            .find(SA)
            .catch(() => ({ items: [] })),
        loadWorkshopTypeNamesByServiceId(),
    ]);

    const orders = (ordersResult.items || []).filter(o => !o.cancelledAt);
    const dateKeySet = new Set(dateKeys);
    const relevant = orders.filter(o => dateKeySet.has(toDateKey(o.workshopStart)));
    const serviceIds = [...new Set(relevant.map(o => o.serviceId).filter(Boolean))];
    const slotsByService = await loadSessionSlotsByService(serviceIds, rangeStart, rangeEnd);

    const orderIds = relevant.map(o => o._id);
    const participantsByOrderId = {};
    if (orderIds.length) {
        const pResult = await wixData.query('WorkshopParticipants')
            .hasSome('orderId', orderIds)
            .limit(1000)
            .find(SA)
            .catch(() => ({ items: [] }));
        for (const p of (pResult.items || [])) {
            if (p.cancelledAt) continue;
            if (!participantsByOrderId[p.orderId]) participantsByOrderId[p.orderId] = [];
            participantsByOrderId[p.orderId].push({
                name: p.name || '',
                childrenCount: p.childrenCount || 0,
                hasChildren: !!p.hasChildren,
            });
        }
    }
    const sketchesByOrderId = await loadSketchImagesByOrderId(orderIds);

    return relevant.map(order => ({
        orderId: order._id,
        serviceId: order.serviceId || '',
        date: toDateKey(order.workshopStart),
        workshopStart: order.workshopStart,
        workshopEnd: resolveWorkshopEnd(order, slotsByService),
        workshopType: typeNamesByServiceId[order.serviceId] || order.workshopType || 'סדנה',
        organizerName: order.organizerName || '',
        organizerPhone: order.organizerPhone || '',
        adults: order.adults || 0,
        children: order.children || 0,
        quantity: (order.adults || 0) + (order.children || 0),
        customerNotes: order.customerNotes || '',
        participants: participantsByOrderId[order._id] || [],
        sketches: sketchesByOrderId[order._id] || [],
        source: workshopOrderSource(order),
    })).sort((a, b) => new Date(a.workshopStart) - new Date(b.workshopStart));
}

/**
 * Confirmed (signed + paid) private-event Quotes this employee is assigned to,
 * on their SCHEDULED dates. Quotes are assigned directly (assignedStaffIds),
 * not through the board/type session model regular workshops use.
 */
async function loadScheduledQuoteWorkshops(scheduledSubmissions, employeeId) {
    const dateKeys = [...new Set(scheduledSubmissions.map(s => s.date).filter(Boolean))];
    if (!dateKeys.length || !employeeId) return [];

    const sorted = [...dateKeys].sort();
    const rangeStart = new Date(`${sorted[0]}T00:00:00Z`);
    rangeStart.setUTCDate(rangeStart.getUTCDate() - 1);
    const rangeEnd = new Date(`${sorted[sorted.length - 1]}T23:59:59Z`);
    rangeEnd.setUTCDate(rangeEnd.getUTCDate() + 1);
    const dateKeySet = new Set(dateKeys);

    const result = await wixData.query('Quotes')
        .hasSome('assignedStaffIds', [employeeId])
        .eq('status', 'signed')
        .ge('eventDate', rangeStart)
        .le('eventDate', rangeEnd)
        .limit(200)
        .find(SA)
        .catch(() => ({ items: [] }));

    const coStaffIds = [...new Set((result.items || []).flatMap(q => q.assignedStaffIds || []))];
    const [catalog, staffRes] = coStaffIds.length ? await Promise.all([
        loadAddonsCatalog().catch(() => []),
        wixData.query('Dashboard_Roles').hasSome('_id', coStaffIds).limit(100).find(SA).catch(() => ({ items: [] })),
    ]) : [[], { items: [] }];
    const staffNames = Object.fromEntries(staffRes.items.map(r => [r._id, r.displayName || '']));

    return (result.items || [])
        .filter(q => !q.cancelledAt && Number(q.paidAmount) > 0)
        .map(q => {
            const date = toDateKey(q.eventDate);
            if (!dateKeySet.has(date)) return null;
            const duties = effectiveDuties(q.extras, q.assignedStaffIds, q.staffDuties, catalog);
            return {
                emoji: dutiesEmoji(duties),
                duties: namedDuties(duties, staffNames),
                orderId: `quote-${q._id}`,
                serviceId: '',
                date,
                workshopStart: q.eventDate,
                workshopEnd: q.eventDate,
                workshopType: q.requestedWorkshop || (q.eventType === 'birthday' ? 'יום הולדת' : 'אירוע פרטי'),
                organizerName: q.customerName || '',
                organizerPhone: q.customerPhone || '',
                adults: Number(q.adults) || 0,
                children: Number(q.participants) || 0,
                quantity: (Number(q.adults) || 0) + (Number(q.participants) || 0),
                customerNotes: q.customerNotes || '',
                staffNotes: q.notesVisibleToStaff ? (q.notes || '') : '',
                participants: [],
                sketches: [],
                source: q.eventType === 'birthday' ? 'quote-birthday' : 'quote-event',
            };
        })
        .filter(Boolean)
        .sort((a, b) => new Date(a.workshopStart) - new Date(b.workshopStart));
}

function hmToMinutes(t) {
    const m = /^(\d{1,2}):(\d{2})$/.exec(String(t || '').trim());
    return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}

function isoToHm(iso) {
    if (!iso) return null;
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return null;
    return new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Asia/Jerusalem', hour: '2-digit', minute: '2-digit', hour12: false,
    }).format(d);
}

function hmRangesOverlap(aStart, aEnd, bStart, bEnd) {
    const as = hmToMinutes(aStart);
    const bs = hmToMinutes(bStart);
    if (as == null || bs == null) return false;
    const ae = hmToMinutes(aEnd);
    const be = hmToMinutes(bEnd);
    const a2 = ae == null || ae <= as ? as + 1 : ae;
    const b2 = be == null || be <= bs ? bs + 1 : be;
    return as < b2 && bs < a2;
}

/** With `employeeId`, only the sessions that employee is assigned to. */
function typeSessionRanges(t, employeeId = null) {
    return [...(t?.sessions || [])].sort()
        .filter(start => !employeeId || isAssignedToSession(t, employeeId, start))
        .map(start => ({
        start,
        end: t.sessionEnds?.[start] || null,
        startHm: isoToHm(start),
        endHm: isoToHm(t.sessionEnds?.[start]),
    }));
}

function assignedTypesForEmployee(day, employeeId) {
    return Object.values(day?.types || {}).filter(t => t.assignedEmployeeIds?.includes(employeeId));
}

function rangesOverlapAny(a, b) {
    return a.some(r1 => b.some(r2 => hmRangesOverlap(r1.startHm, r1.endHm, r2.startHm, r2.endHm)));
}

/** Keep only workshops the employee is actually assigned to that day. */
function filterAssignedWorkshopDetails(details, board, serviceIdToTypeId, employeeId) {
    return (details || [])
        .filter(w => {
            const typeId = serviceIdToTypeId[w.serviceId];
            return !!typeId && isAssignedToSession(board.days[w.date]?.types?.[typeId], employeeId, w.workshopStart);
        })
        .map(({ serviceId, ...rest }) => rest);
}

/** Month keys the employee can submit into: current month + monthsAheadAllowed. */
function getVisibleMonthKeys(settings, now) {
    return getOpenMonthKeys(settings, now);
}

function buildMonthsSummary(role, settings, submissions, now, vacations) {
    // evaluateQuota/evaluateWeekendCompliance expect { status, date|dateKey, startTime }.
    const subsForRules = submissions.map(s => ({ status: s.status, dateKey: s.date, startTime: s.startTime }));
    const openMonths = getVisibleMonthKeys(settings, now);
    return openMonths.map(monthKey => {
        const quota = evaluateQuota(role, settings, monthKey, subsForRules, vacations);
        const weekend = evaluateWeekendCompliance(role, settings, monthKey, subsForRules, vacations);
        const weekendGate = evaluateWeekendGate(role, settings, monthKey, subsForRules, vacations, now);
        const isCurrent = monthKey === toMonthKey(now);

        // Submission is open for every future day in the visible range.
        // Period bounds stay on the payload for quota progress only.
        const periodA = getPeriodForDate(`${monthKey}-01`);
        const periodB = getPeriodForDate(`${monthKey}-16`);

        return {
            monthKey,
            isCurrentMonth: isCurrent,
            deadline: null,
            open: true,
            windowA: { start: periodA.start, end: periodA.end, deadline: periodA.deadline.toISOString(), open: true },
            windowB: { start: periodB.start, end: periodB.end, deadline: periodB.deadline.toISOString(), open: true },
            quota,
            weekend,
            weekendGate,
            // Consolidated progress-bar payload: three components summing to 100%.
            progress: {
                shifts: {
                    submitted: quota.submitted, required: quota.required, requiredBase: quota.requiredBase, exempt: quota.vacationExempt,
                    aeSubmitted: quota.aeSubmittedTotal, aeRequired: quota.aeRequiredTotal,
                },
                fridays: {
                    submitted: weekend.fridays.submitted, required: weekend.fridays.required, requiredBase: weekend.fridays.requiredBase, exempt: weekend.fridays.vacationExempt,
                    morningSubmitted: weekend.fridays.morningSubmitted, afternoonSubmitted: weekend.fridays.afternoonSubmitted,
                    morningRequired: weekend.fridays.morningRequired, afternoonRequired: weekend.fridays.afternoonRequired,
                    morningMet: weekend.fridays.morningMet, afternoonMet: weekend.fridays.afternoonMet,
                },
                saturdays: { submitted: weekend.saturdays.submitted, required: weekend.saturdays.required, requiredBase: weekend.saturdays.requiredBase, exempt: weekend.saturdays.vacationExempt },
            },
        };
    });
}

/** Upcoming 2-week submission windows + how many shifts are still missing for each. */
function buildUpcomingWindows(role, settings, submissions, now, vacations) {
    const subsForRules = submissions.map(s => ({ status: s.status, dateKey: s.date, startTime: s.startTime }));
    return getUpcomingPeriods(now, 2).map(period => {
        const quota = evaluatePeriodQuota(role, settings, period, subsForRules, vacations);
        return {
            start: period.start,
            end: period.end,
            deadline: period.deadline.toISOString(),
            required: quota.required,
            submitted: quota.submitted,
            missing: quota.missing,
            aeMissing: quota.aeMissing,
            met: quota.met,
        };
    });
}

// ---------------------------------------------------------------------------
// Web methods
// ---------------------------------------------------------------------------

export const getMyPortalData = webMethod(Permissions.Anyone, async () => {
    const { member, role } = await assertEmployeeAccess('submitAvailability');
    const now = new Date();

    const [settings, roleRow] = await Promise.all([
        loadSettings(),
        ensureRoleProfile(role, member).then(loadRoleWithSkills),
    ]);

    if (roleRow.active === false) {
        throw new Error('ACCESS_DENIED: Employee profile is inactive.');
    }

    const [rawSubmissions, changeRequests, mySwapRequests, vacations, myVacations, requests, studioJobs] = await Promise.all([
        loadMySubmissions(roleRow._id, now),
        loadMyChangeRequests(roleRow._id),
        loadMySwapRequests(roleRow._id),
        loadVacationsForEmployee(roleRow._id),
        loadVacationHistoryForEmployee(roleRow._id),
        loadEmployeeRequests(roleRow._id),
        loadStudioJobsForEmployee(roleRow._id, `${now.getUTCFullYear() - 1}-01-01`),
    ]);
    const submissions = rawSubmissions.map(mapSubmission);
    const scheduled = submissions.filter(s => s.status === SUBMISSION_STATUS.SCHEDULED);
    const scheduledByDate = {};
    for (const s of scheduled) scheduledByDate[s.date] = s;

    // Personalized day states + offers/open calls (per-skill capacity model).
    // Same horizon as the months summary: current month through monthsAheadAllowed.
    const openMonths = getVisibleMonthKeys(settings, now);
    const lastMonth = openMonths[openMonths.length - 1];
    const [ly, lm] = lastMonth.split('-').map(Number);
    const rangeFrom = toDateKey(now);
    const rangeTo = `${lastMonth}-${String(new Date(Date.UTC(ly, lm, 0)).getUTCDate()).padStart(2, '0')}`;
    const [board, { typesById, serviceIdToTypeId }, rawScheduledWorkshops, scheduledQuoteWorkshops] = await Promise.all([
        buildBoard(rangeFrom, rangeTo, { includeOffers: true }),
        loadWorkshopTypeMap(),
        loadScheduledWorkshopDetails(scheduled),
        loadScheduledQuoteWorkshops(scheduled, roleRow._id),
    ]);
    const mySkills = getRoleSkillWorkshopIds(roleRow);
    const scheduledWorkshops = [
        ...filterAssignedWorkshopDetails(rawScheduledWorkshops, board, serviceIdToTypeId, roleRow._id),
        ...scheduledQuoteWorkshops,
    ];

    const dayStates = {};
    for (const [dateKey, day] of Object.entries(board.days)) {
        if (dateKey <= rangeFrom) continue;
        const assignedTypes = assignedTypesForEmployee(day, roleRow._id);
        dayStates[dateKey] = {
            state: personalDayState(day, mySkills),
            // Only workshops this employee is assigned to — other same-day
            // sessions stay hidden so the calendar cannot leak the schedule.
            workshops: assignedTypes.map(t => {
                const ranges = typeSessionRanges(t, roleRow._id);
                return {
                    id: t.typeId,
                    name: t.name,
                    times: ranges.map(r => r.start),
                    timeRanges: ranges.map(({ start, end }) => ({ start, end })),
                };
            }),
        };
    }

    const myOffers = (board.offers || [])
        .filter(o => o.kind === OFFER_KIND.WAITLIST_OFFER
            && o.status === OFFER_STATUS.PENDING
            && o.employeeId === roleRow._id)
        .map(o => ({
            id: o._id,
            date: o.dateKey || toDateKey(o.date),
            workshopName: o.workshopName || 'סדנה',
            expiresAt: o.expiresAt || null,
        }));
    const openCalls = (board.offers || [])
        .filter(o => {
            if (o.kind !== OFFER_KIND.OPEN_CALL || o.status !== OFFER_STATUS.OPEN) return false;
            if (!mySkills.includes(o.workshopTypeId)) return false;
            const dateKey = o.dateKey || toDateKey(o.date);
            const t = board.days[dateKey]?.types?.[o.workshopTypeId];
            if (t?.assignedEmployeeIds?.includes(roleRow._id)) return false;
            const callRanges = typeSessionRanges(t);
            const assignedRanges = assignedTypesForEmployee(board.days[dateKey], roleRow._id)
                .flatMap(type => typeSessionRanges(type, roleRow._id));
            if (assignedRanges.length) {
                if (!callRanges.length || rangesOverlapAny(assignedRanges, callRanges)) return false;
                return true;
            }
            const sub = scheduledByDate[dateKey];
            if (sub?.startTime && sub.endTime) {
                if (!callRanges.length) return false;
                if (callRanges.some(r => hmRangesOverlap(sub.startTime, sub.endTime, r.startHm, r.endHm))) return false;
            }
            return true;
        })
        .map(o => {
            const dateKey = o.dateKey || toDateKey(o.date);
            const t = board.days[dateKey]?.types?.[o.workshopTypeId];
            const ranges = typeSessionRanges(t);
            const first = ranges[0] || {};
            return {
                id: o._id,
                date: dateKey,
                workshopTypeId: o.workshopTypeId || null,
                sessionTime: first.start || null,
                sessionEnd: first.end || null,
                timeRanges: ranges.map(({ start, end }) => ({ start, end })),
            };
        })
        .sort((a, b) => {
            const byDate = (a.date || '').localeCompare(b.date || '');
            if (byDate) return byDate;
            return (a.sessionTime || '').localeCompare(b.sessionTime || '');
        });

    return {
        dayStates,
        allWorkshopTypes: Object.values(typesById).filter(t => mySkills.includes(t.id)),
        myOffers,
        openCalls,
        holidays: settings.holidays || [],
        dayNotes: settings.dayNotes || {},
        // Only sent to employees holding the sketchSewingSkill flag — this is
        // the sole gate that lets these manager-defined days become visible.
        sketchSewingDays: getRolePermissionValue(roleRow, 'sketchSewingSkill') ? (settings.sketchSewingDays || {}) : {},
        user: {
            name: roleRow.displayName || extractMemberName(member, extractMemberEmail(member)),
            phone: roleRow.phone || '',
            email: roleRow.userEmail || extractMemberEmail(member) || '',
            certifications: getRoleSkillWorkshopIds(roleRow)
                .map(id => typesById[id]?.name)
                .filter(Boolean),
            joinedAt: roleRow._createdDate
                ? new Date(roleRow._createdDate).toISOString()
                : null,
            minShiftsPerWeek: Number.isFinite(Number(roleRow.minShiftsPerWeek)) && Number(roleRow.minShiftsPerWeek) > 0
                ? Number(roleRow.minShiftsPerWeek)
                : null,
            minShiftHours: Number.isFinite(Number(roleRow.minShiftHours)) && Number(roleRow.minShiftHours) > 0
                ? Number(roleRow.minShiftHours)
                : null,
            roleType: roleRow.roleType || 'Employee',
            roleLabel: ROLE_TYPE_LABELS[roleRow.roleType] || roleRow.roleType || 'עובד/ת',
            isTrainee: !!roleRow.isTrainee || roleRow.roleType === 'Trainee',
            color: roleRow.color || null,
            permissions: buildPermissionsFromRole(roleRow),
        },
        rules: {
            minShiftHours: getMinShiftHours(roleRow, settings),
            requiredShiftsPerWeek: getRequiredShiftsPerWeek(roleRow, settings),
            defaultMinShiftHours: settings.defaultMinShiftHours,
            defaultMinShiftsPerWeek: settings.defaultMinShiftsPerWeek,
            deadlineDaysBeforeMonthEnd: settings.deadlineDaysBeforeMonthEnd,
            monthsAheadAllowed: settings.monthsAheadAllowed,
            defaultShiftStart: settings.defaultShiftStart,
            defaultShiftEnd: settings.defaultShiftEnd,
            blockedDates: settings.blockedDates,
            fullDates: settings.fullDates,
            promotedDates: settings.promotedDates,
            bonusUnlockEnabled: settings.bonusUnlockEnabled,
            shiftMinTime: SHIFT_MIN_TIME,
            shiftMaxTime: SHIFT_MAX_TIME,
        },
        months: buildMonthsSummary(roleRow, settings, submissions, now, vacations),
        upcomingWindows: buildUpcomingWindows(roleRow, settings, submissions, now, vacations),
        submissions,
        scheduledWorkshops,
        studioJobs,
        changeRequests,
        mySwapRequests,
        myVacations,
        availabilityRequests: requests.filter(r =>
            (r.status === REQUEST_STATUS.PENDING || r.status === REQUEST_STATUS.REJECTED)
            && r.monthKeys.some(m => m >= toMonthKey(now))),
        serverNow: now.toISOString(),
    };
});

/** Employee: request one or more days off (manager approval required). */
export const requestDayOff = webMethod(Permissions.Anyone, async (dates, notes) => {
    const { role } = await assertEmployeeAccess('submitAvailability');
    if (!Array.isArray(dates) || !dates.length) throw new Error('BAD_REQUEST: יש לבחור לפחות יום אחד.');
    const result = await requestEmployeeDaysOff(role, dates, notes);
    await publishSchedulingUpdate('vacation-requested', { employeeId: role._id });
    return result;
});

/**
 * Submits availability shifts + day-off marks. Below the monthly minimum:
 * held for manager approval only if the days off complete it, otherwise blocked.
 * @param {Array<{date: string, startTime: string, endTime: string, notes?: string}>} shifts
 * @param {string[]} [dayOffDates]
 */
export const submitAvailability = webMethod(Permissions.Anyone, async (shifts, dayOffDates) => {
    const { member, role } = await assertEmployeeAccess('submitAvailability');
    const now = new Date();

    const [settings, roleRow] = await Promise.all([
        loadSettings(),
        ensureRoleProfile(role, member),
    ]);
    if (roleRow.active === false) {
        throw new Error('ACCESS_DENIED: Employee profile is inactive.');
    }

    const [existingRaw, vacationHistory, requests] = await Promise.all([
        loadMySubmissions(roleRow._id, now),
        loadVacationHistoryForEmployee(roleRow._id),
        loadEmployeeRequests(roleRow._id),
    ]);
    const vacations = vacationHistory.filter(v => v.status === VACATION_STATUS.APPROVED);
    const existing = existingRaw.map(toRuleRow);

    const cleanShifts = (Array.isArray(shifts) ? shifts : []).map(s => ({
        date: String(s?.date || '').trim(),
        startTime: String(s?.startTime || settings.defaultShiftStart).trim(),
        endTime: String(s?.endTime || settings.defaultShiftEnd).trim(),
        notes: typeof s?.notes === 'string' ? s.notes.slice(0, 500) : '',
    }));
    const todayKey = toDateKey(now);
    const daysOff = [...new Set(Array.isArray(dayOffDates) ? dayOffDates : [])]
        .filter(d => /^\d{4}-\d{2}-\d{2}$/.test(d) && d > todayKey).sort();
    const reject = (message) => ({ ok: false, errors: [{ date: null, message }], inserted: 0 });

    if (cleanShifts.length || !daysOff.length) {
        const validation = validateSubmission(cleanShifts, roleRow, settings, existing, { now, vacations });
        if (!validation.ok) return { ok: false, errors: validation.errors, inserted: 0 };
    }

    const months = [...new Set([...cleanShifts.map(s => s.date), ...daysOff].map(d => d.slice(0, 7)))];
    const hasRequest = (monthKey, status) => requests.some(r => r.status === status && r.monthKeys.includes(monthKey));
    if (months.some(m => hasRequest(m, REQUEST_STATUS.PENDING))) {
        return reject('כבר קיימת הגשה שממתינה לאישור מנהל/ת לחודש זה.');
    }

    const combined = [
        ...existing,
        ...cleanShifts.map(s => ({ status: SUBMISSION_STATUS.SUBMITTED, dateKey: s.date, startTime: s.startTime })),
    ];
    const gateFor = (monthKey, off) => evaluateSubmissionGate(roleRow, settings, monthKey, combined, off, now);
    const unmet = months
        .filter(m => !hasRequest(m, REQUEST_STATUS.APPROVED))
        .map(m => gateFor(m, vacations))
        .filter(g => !g.met);

    // Quota met → shifts go in, days off become a regular vacation request.
    if (unmet.length) {
        const pendingOff = vacationHistory.filter(v => v.status === VACATION_STATUS.PENDING);
        const allOff = [...vacations, ...pendingOff, ...daysOff.map(d => ({ startDate: d, endDate: d }))];
        const remaining = unmet.flatMap(g => gateFor(g.monthKey, allOff).lines);

        // Days off complete the quota → everything waits for the manager.
        if (!remaining.length) {
            const dayOffDates = [...new Set([...daysOff,
                ...pendingOff.map(v => v.startDate).filter(d => months.includes(d.slice(0, 7)))])].sort();
            await createRequest(roleRow, {
                monthKeys: months, shifts: cleanShifts, dayOffDates, missing: unmet.flatMap(g => g.lines),
            });
            await closeRejectedRequests(requests, months);
            await publishSchedulingUpdate('availability-request', { employeeId: roleRow._id });
            return { ok: true, held: true, errors: [], inserted: 0 };
        }
        if (cleanShifts.length) {
            return { ok: false, code: 'QUOTA_INCOMPLETE', missing: remaining, errors: [], inserted: 0 };
        }
    }

    const dayOffCount = daysOff.length
        ? (await requestEmployeeDaysOff(roleRow, daysOff)).created.length
        : 0;
    const result = await insertAvailabilityShifts(roleRow, settings, cleanShifts);
    if (cleanShifts.length) await closeRejectedRequests(requests, months);
    await publishSchedulingUpdate('submission', { dates: result.dates });
    return { ok: true, errors: [], dayOffCount, ...result };
});

/** Withdraws a future, not-yet-scheduled submission owned by the caller. */
export const withdrawAvailability = webMethod(Permissions.Anyone, async (submissionId) => {
    const { member, role } = await assertEmployeeAccess('submitAvailability');
    if (!submissionId) throw new Error('BAD_REQUEST: submissionId is required.');

    const roleRow = await ensureRoleProfile(role, member);
    const item = await wixData.get('AvailabilitySubmissions', submissionId, SA).catch(() => null);
    if (!item || item.employeeId !== roleRow._id) {
        throw new Error('NOT_FOUND: Submission not found.');
    }
    if (item.status !== SUBMISSION_STATUS.SUBMITTED) {
        throw new Error('FORBIDDEN: ניתן לבטל ישירות רק משמרות שטרם אושרו — למשמרות משובצות/בהמתנה יש לשלוח בקשת מחיקה.');
    }
    if (toDateKey(item.date) <= toDateKey(new Date())) {
        throw new Error('FORBIDDEN: לא ניתן לבטל זמינות לתאריך שעבר.');
    }
    if (!isWithinEditWindow(item)) {
        throw new Error('FORBIDDEN: חלפו 30 הדקות לעריכה חופשית — יש לשלוח בקשת מחיקה שתאושר על ידי מנהל/ת.');
    }

    // Withdrawal must not drop a completed month below the minimum.
    const monthKey = item.monthKey || toMonthKey(item.date);
    const [settings, rows, vacations, requests] = await Promise.all([
        loadSettings(),
        loadMySubmissions(roleRow._id),
        loadVacationsForEmployee(roleRow._id),
        loadEmployeeRequests(roleRow._id),
    ]);
    const gate = (list) => evaluateSubmissionGate(roleRow, settings, monthKey, list.map(toRuleRow), vacations).met;
    const approved = requests.some(r => r.status === REQUEST_STATUS.APPROVED && r.monthKeys.includes(monthKey));
    if (!approved && gate(rows) && !gate(rows.filter(r => r._id !== submissionId))) {
        throw new Error('FORBIDDEN: ביטול המשמרת יוריד אותך מתחת למכסת המינימום. הגישו קודם משמרת חלופית.');
    }

    await wixData.remove('AvailabilitySubmissions', submissionId, SA);
    await publishSchedulingUpdate('withdrawal', { dates: [toDateKey(item.date)] });
    // console.log(`[employeeService] withdrawAvailability: role=${roleRow._id} removed=${submissionId}`);
    return { ok: true };
});

/**
 * Free edit of a SUBMITTED (not-yet-placed) shift owned by the caller.
 * SCHEDULED/STANDBY shifts must go through requestShiftChange instead.
 */
export const updateSubmission = webMethod(Permissions.Anyone, async (submissionId, patch) => {
    const { member, role } = await assertEmployeeAccess('submitAvailability');
    if (!submissionId) throw new Error('BAD_REQUEST: submissionId is required.');

    const roleRow = await ensureRoleProfile(role, member);
    const item = await wixData.get('AvailabilitySubmissions', submissionId, SA).catch(() => null);
    if (!item || item.employeeId !== roleRow._id) {
        throw new Error('NOT_FOUND: Submission not found.');
    }
    if (item.status !== SUBMISSION_STATUS.SUBMITTED) {
        throw new Error('FORBIDDEN: ניתן לערוך ישירות רק משמרות שטרם אושרו — למשמרות משובצות/בהמתנה יש לשלוח בקשת שינוי.');
    }
    if (toDateKey(item.date) <= toDateKey(new Date())) {
        throw new Error('FORBIDDEN: לא ניתן לערוך זמינות לתאריך שעבר.');
    }
    if (!isWithinEditWindow(item)) {
        throw new Error('FORBIDDEN: חלפו 30 הדקות לעריכה חופשית — יש לשלוח בקשת שינוי שתאושר על ידי מנהל/ת.');
    }

    const startTime = String(patch?.startTime || '').trim();
    const endTime = String(patch?.endTime || '').trim();
    if (startTime < SHIFT_MIN_TIME || startTime > SHIFT_MAX_TIME || endTime < SHIFT_MIN_TIME || endTime > SHIFT_MAX_TIME) {
        throw new Error(`BAD_REQUEST: שעות המשמרת חייבות להיות בין ${SHIFT_MIN_TIME} ל-${SHIFT_MAX_TIME}.`);
    }
    const settings = await loadSettings();
    const hrs = shiftHours(startTime, endTime);
    const minHrs = getMinShiftHours(roleRow, settings);
    if (hrs === null || hrs < minHrs) {
        throw new Error(`BAD_REQUEST: אורך המשמרת קצר מהמינימום (${minHrs} שעות) או שהשעות שגויות.`);
    }
    const dateKey = toDateKey(item.date);
    const shortDayErr = validateShiftWithinShortDay(dateKey, startTime, endTime, settings);
    if (shortDayErr) throw new Error(`BAD_REQUEST: ${shortDayErr}`);

    await wixData.update('AvailabilitySubmissions', {
        ...item,
        startTime,
        endTime,
        hours: hrs,
    }, SA);
    await publishSchedulingUpdate('submission-edit', { dates: [toDateKey(item.date)] });
    // console.log(`[employeeService] updateSubmission: role=${roleRow._id} id=${submissionId}`);
    return { ok: true };
});

/** Scheduled-workshop details for a given month (or all upcoming when omitted). */
export const getMyScheduledWorkshops = webMethod(Permissions.Anyone, async (monthKey) => {
    const { member, role } = await assertEmployeeAccess('submitAvailability');
    const roleRow = await ensureRoleProfile(role, member);

    let query = wixData.query('AvailabilitySubmissions')
        .eq('employeeId', roleRow._id)
        .eq('status', SUBMISSION_STATUS.SCHEDULED);
    if (monthKey && /^\d{4}-\d{2}$/.test(monthKey)) {
        query = query.eq('monthKey', monthKey);
    } else {
        query = query.ge('date', new Date());
    }
    const result = await query.ascending('date').limit(500).find(SA).catch(() => ({ items: [] }));
    const scheduled = (result.items || []).map(mapSubmission);
    const details = await loadScheduledWorkshopDetails(scheduled);
    if (!details.length) return [];
    const dates = details.map(w => w.date).filter(Boolean).sort();
    const [board, { serviceIdToTypeId }] = await Promise.all([
        buildBoard(dates[0], dates[dates.length - 1]),
        loadWorkshopTypeMap(),
    ]);
    return filterAssignedWorkshopDetails(details, board, serviceIdToTypeId, roleRow._id);
});
