/**
 * Staff admin web methods (Module B) — powers the admin tab in the
 * employee-portal CE. Strictly separate from dashboardService (order dashboard).
 *
 * Permission gates (staffRoles.js): manageEmployeeSystem (admin tab access),
 * viewTeamSchedule (read), manageEmployees,
 * manageRules, manageScheduling, manageRates. Rates are stripped from
 * payloads unless the caller holds manageRates.
 */
import wixData from 'wix-data';
import { Permissions, webMethod } from 'wix-web-module';
import { staffMembers } from '@wix/bookings';
import { auth } from '@wix/essentials';
import {
    assertEmployeeAccess,
    buildPermissionsFromPreset,
    getRolePermissionValue,
    PERMISSION_GROUPS,
    PERMISSION_KEYS,
    PERMISSION_LABELS,
    refId,
    refIds,
    attachSkillsToRoles,
    ROLE_TYPE_LABELS,
    ROLE_TYPES,
} from 'backend/staffRoles.js';
import {
    SUBMISSION_STATUS,
    toDateKey,
    evaluateQuota,
    evaluateWeekendCompliance,
    WORK_TYPES,
    WORK_TYPE_LABELS,
    DEFAULT_WORK_TYPE,
    normalizeWorkType,
    classifyShiftSlot,
} from 'backend/availabilityRules.js';
import { TASK_TYPES, TASK_LABELS } from 'backend/timeClockService.web.js';
import { getOrdersGroupDetails, logOrderAction } from 'backend/dashboardService.web.js';
import { loadCupLabels } from 'backend/sessionGroups.js';
import { paidAmountOf } from 'backend/orderUtils.js';
import { reconcileManualPaymentLinkOrder } from 'backend/manualOrders.js';
import { syncHebcalHolidays } from 'backend/holidayService.js';
import { TUFTING_SERVICE_IDS } from 'backend/sketchEditingPolicy.js';
import {
    buildBoard,
    typeFilledCount,
    requiredInstructorsFor,
    canonicalSessionKey,
    isAssignedToSession,
    loadSettings,
    loadRulesByTypeId,
    loadWorkshopTypeMap,
    RULE_TYPES,
    RULE_DEFAULTS,
    DEFAULT_RULE_TYPE_BY_WORKSHOP_ID,
    runScheduling,
    publishSchedulingUpdate,
    closeResolvedOffersForDate,
    OFFER_STATUS,
    ASSIGNMENT_STATUS,
} from 'backend/schedulingEngine.js';
import {
    loadVacationsOverlappingRange,
    loadVacationsForEmployee,
    listAllVacations,
    saveVacation as saveVacationRow,
    deleteVacation as deleteVacationRow,
    decideVacationRequest,
    VACATION_STATUS,
} from 'backend/vacations.js';
import {
    TEMPLATE_USE,
    assertTemplateUse,
    mapTemplateRow,
} from 'backend/whatsappTemplates.js';
import { EMPLOYEE_ACTION_KEYS } from 'backend/employeeTemplates.js';
import { listPendingRequests, decideRequest, notifyVacationDecision } from 'backend/availabilityRequests.js';
import { enqueueNotification, flushOutbox, PRIORITY } from 'backend/notificationOutbox.js';
import { shapeBoardDays } from 'backend/scheduleDayShape.js';
import { loadTrainingCatalog, trainingList, withTrainings, saveTrainings } from 'backend/staffTrainings.js';
import { hasStudioJobs, loadStudioJobs } from 'backend/studioJobs.js';
import { ALL_CANDLES_SERVICE_IDS } from 'backend/workshopServiceIds.js';

const PORTAL_URL = 'https://www.studiohappy.art/employee-portal';

const SA = { suppressAuth: true };

/** Normalizes a shift task-type value against TASK_TYPES (from timeClockService); returns null if unset/invalid. */
function normalizeTaskType(value) {
    const raw = String(value || '').trim().toUpperCase();
    return TASK_TYPES.includes(raw) ? raw : null;
}

async function queryStaffMembers(query, options) {
    return staffMembers.queryStaffMembers(query, options);
}

/** Normalizes Bookings staff _id for Set lookups (case-insensitive GUID). */
function normalizeBookingStaffId(id) {
    if (!id) return null;
    const s = String(id).trim();
    return s ? s.toLowerCase() : null;
}

function buildBookingStaffIdSet(staffList) {
    const set = new Set();
    for (const member of staffList || []) {
        const id = normalizeBookingStaffId(member?._id || member?.id);
        if (id) set.add(id);
    }
    return set;
}

/**
 * True when Dashboard_Roles.connectedStaff points to a live Bookings staff _id.
 * Requires connectedStaff to be set AND that id to exist in queryStaffMembers results.
 */
export function isConnectedStaffBookingsLinked(connectedStaff, bookingStaffIdSet) {
    const connectedId = normalizeBookingStaffId(refId(connectedStaff));
    if (!connectedId || !bookingStaffIdSet?.size) return false;
    return bookingStaffIdSet.has(connectedId);
}

/** Loads all Bookings staff (paginated + non-service-providers). */
async function loadAllBookingStaffMembers() {
    const byId = new Map();

    async function fetchPages(queryBase = {}) {
        let cursor;
        do {
            const query = {
                ...queryBase,
                cursorPaging: { limit: 100, ...(cursor ? { cursor } : {}) },
            };
            const response = await queryStaffMembers(query);
            for (const member of (response?.staffMembers || [])) {
                const id = member?._id || member?.id;
                if (id) byId.set(id, member);
            }
            cursor = response?.pagingMetadata?.cursors?.next;
        } while (cursor);
    }

    await fetchPages();
    await fetchPages({ filter: { serviceProvider: { $eq: false } } }).catch(() => {});

    if (typeof staffMembers.queryStaffMembersV2 === 'function') {
        try {
            let cursor;
            do {
                const response = await staffMembers.queryStaffMembersV2({
                    cursorPaging: { limit: 100, ...(cursor ? { cursor } : {}) },
                });
                for (const member of (response?.staffMembers || [])) {
                    const id = member?._id || member?.id;
                    if (id) byId.set(id, member);
                }
                cursor = response?.pagingMetadata?.cursors?.next;
            } while (cursor);
        } catch (_) { /* V2 optional */ }
    }

    return [...byId.values()];
}

const WIX_NEW_STAFF_URL = 'https://manage.wix.com/dashboard/f0548b42-7f52-447c-9076-45112f85765b/bookings/staff?referralInfo=search';

function monthRange(monthKey) {
    if (!/^\d{4}-\d{2}$/.test(monthKey || '')) throw new Error('BAD_REQUEST: monthKey לא תקין.');
    const [y, m] = monthKey.split('-').map(Number);
    const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
    return { fromKey: `${monthKey}-01`, toKey: `${monthKey}-${String(lastDay).padStart(2, '0')}` };
}

/** Adds/subtracts days from a 'YYYY-MM-DD' key (plain calendar arithmetic, UTC). */
function shiftDateKey(dateKey, days) {
    const [y, m, d] = dateKey.split('-').map(Number);
    return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

/** Workshop typeIds (CMS `workshops` rows) whose serviceIds include a tufting Bookings service. */
async function loadTuftingTypeIdSet() {
    const { serviceIdToTypeId } = await loadWorkshopTypeMap();
    return new Set(Object.values(TUFTING_SERVICE_IDS).map(sid => serviceIdToTypeId[sid]).filter(Boolean));
}

/** Whether any tufting workshop appears on the board for this single date (paid or Bookings-scheduled). */
async function dateHasTuftingWorkshop(dateKey) {
    const [tuftingTypeIds, board] = await Promise.all([
        loadTuftingTypeIdSet(),
        buildBoard(dateKey, dateKey),
    ]);
    const day = board.days[dateKey];
    if (!day) return false;
    return Object.keys(day.types).some(id => tuftingTypeIds.has(id));
}

function mapEmployeeForAdmin(role, canSeeRates, canManageRoles, bookingStaffIdSet) {
    const staffId = refId(role.connectedStaff);
    return {
        id: role._id,
        displayName: role.displayName || '(ללא שם)',
        roleType: role.roleType || 'Employee',
        roleLabel: ROLE_TYPE_LABELS[role.roleType] || role.roleType || 'עובד/ת',
        active: role.active !== false,
        isTrainee: !!role.isTrainee,
        phone: role.phone || '',
        color: role.color || null,
        seniority: role.seniority || '',
        priorityRank: role.priorityRank ?? null,
        minShiftsPerWeek: role.minShiftsPerWeek ?? null,
        minShiftHours: role.minShiftHours ?? null,
        requiredFridaysPerMonth: role.requiredFridaysPerMonth ?? null,
        requiredSaturdaysPerMonth: role.requiredSaturdaysPerMonth ?? null,
        skillIds: refIds(role.skills),
        staffId,
        connectedStaffId: staffId,
        bookingsLinked: bookingStaffIdSet
            ? isConnectedStaffBookingsLinked(role.connectedStaff, bookingStaffIdSet)
            : undefined,
        ...(canSeeRates ? {
            rateStudio: role.rateStudio ?? null,
            rateInstruction: role.rateInstruction ?? null,
            rateWool: role.rateWool ?? null,
        } : {}),
        ...(canManageRoles ? {
            permissions: Object.fromEntries(PERMISSION_KEYS.map(k => [k, getRolePermissionValue(role, k)])),
        } : {}),
    };
}

// ---------------------------------------------------------------------------
// Read: full admin dataset for a month
// ---------------------------------------------------------------------------

export const getStaffAdminData = webMethod(Permissions.SiteMember, async (monthKey) => {
    const { role } = await assertEmployeeAccess('manageEmployeeSystem');
    const canSeeRates = getRolePermissionValue(role, 'manageRates');
    const canManageRoles = getRolePermissionValue(role, 'manageRoles');
    const { fromKey, toKey } = monthRange(monthKey);
    // Padded ±6 days so Sun–Sat weeks straddling the month boundary are
    // still counted correctly for the weekly-quota tracker below.
    const paddedFromKey = shiftDateKey(fromKey, -6);
    const paddedToKey = shiftDateKey(toKey, 6);

    const canManageEmployees = getRolePermissionValue(role, 'manageEmployees');
    const [board, settings, submissionsRaw, weeklySubsRaw, monthVacationsRaw, tuftingTypeIds, pendingVacationsResult, trainingCatalog] = await Promise.all([
        buildBoard(fromKey, toKey, { includeOffers: true }),
        loadSettings(),
        // All statuses (incl. REJECTED) so the tracker page shows the full picture;
        // board views and quota counts filter REJECTED out downstream.
        wixData.query('AvailabilitySubmissions')
            .eq('monthKey', monthKey)
            .limit(1000).find(SA).catch(() => ({ items: [] })),
        wixData.query('AvailabilitySubmissions')
            .ge('date', new Date(`${paddedFromKey}T00:00:00Z`))
            .le('date', new Date(`${paddedToKey}T23:59:59Z`))
            .ne('status', SUBMISSION_STATUS.REJECTED)
            .limit(1000).find(SA).catch(() => ({ items: [] })),
        loadVacationsOverlappingRange(fromKey, toKey),
        loadTuftingTypeIdSet(),
        canManageEmployees
            ? wixData.query('EmployeeVacations').eq('status', VACATION_STATUS.PENDING).limit(1).find(SA).catch(() => null)
            : Promise.resolve(null),
        loadTrainingCatalog(),
    ]);
    const pendingVacationsTotal = pendingVacationsResult?.totalCount ?? 0;
    const availabilityRequests = canManageEmployees ? await listPendingRequests() : [];

    const vacationsByEmployee = {};
    for (const v of (monthVacationsRaw || [])) {
        if (v.status !== VACATION_STATUS.APPROVED) continue;
        if (!vacationsByEmployee[v.employeeId]) vacationsByEmployee[v.employeeId] = [];
        vacationsByEmployee[v.employeeId].push(v);
    }

    const weeklySubsByEmployee = {};
    for (const s of (weeklySubsRaw.items || [])) {
        if (!weeklySubsByEmployee[s.employeeId]) weeklySubsByEmployee[s.employeeId] = [];
        weeklySubsByEmployee[s.employeeId].push({ status: s.status, dateKey: toDateKey(s.date), startTime: s.startTime });
    }

    const employees = Object.values(board.rolesById)
        .filter(r => getRolePermissionValue(r, 'submitAvailability'))
        .map(r => mapEmployeeForAdmin(r, canSeeRates, canManageRoles))
        .sort((a, b) => (a.priorityRank ?? 999) - (b.priorityRank ?? 999));

    const submissions = (submissionsRaw.items || []).map(s => {
        const date = toDateKey(s.date);
        const assignedType = Object.values(board.days[date]?.types || {})
            .find(t => t.assignedEmployeeIds.includes(s.employeeId));
        return {
            id: s._id,
            employeeId: s.employeeId,
            employeeName: board.rolesById[s.employeeId]?.displayName || '—',
            date,
            startTime: s.startTime || '',
            endTime: s.endTime || '',
            status: s.status,
            managerOverride: !!s.managerOverride,
            byManager: !!s.submittedByName,
            workshopTypeId: assignedType?.typeId || null,
            workshopName: assignedType?.name || null,
            workType: normalizeWorkType(s.workType),
            taskType: normalizeTaskType(s.taskType),
            shiftNote: s.shiftNote || '',
        };
    });

    const [studioJobs, { serviceIdToTypeId }] = await Promise.all([loadStudioJobs(fromKey, toKey), loadWorkshopTypeMap()]);
    const candlesTypeIds = new Set(ALL_CANDLES_SERVICE_IDS.map(sid => serviceIdToTypeId[sid]).filter(Boolean));

    // Day coverage for heatmap/list views.
    const days = shapeBoardDays(board, tuftingTypeIds);

    // Submission tracker: weekly quota + Friday/Saturday compliance per employee.
    const tracker = employees.filter(e => e.active).map(e => {
        const empSubs = weeklySubsByEmployee[e.id] || [];
        const empVacations = vacationsByEmployee[e.id] || [];
        const quota = evaluateQuota(board.rolesById[e.id], settings, monthKey, empSubs, empVacations);
        const weekend = evaluateWeekendCompliance(board.rolesById[e.id], settings, monthKey, empSubs, empVacations);
        return {
            employeeId: e.id,
            name: e.displayName,
            phone: e.phone,
            required: quota.required,
            submitted: quota.submitted,
            met: quota.met,
            weeks: quota.weeks,
            weekend,
        };
    });

    const openOffers = (board.offers || [])
        .filter(o => o.status === OFFER_STATUS.PENDING || o.status === OFFER_STATUS.OPEN)
        .filter(o => {
            const dateKey = o.dateKey || toDateKey(o.date);
            const t = board.days[dateKey]?.types?.[o.workshopTypeId];
            return !t || typeFilledCount(t) < t.required;
        })
        .map(o => ({
            id: o._id,
            kind: o.kind,
            status: o.status,
            date: o.dateKey || toDateKey(o.date),
            workshopName: o.workshopName || '',
            workshopTypeId: o.workshopTypeId || null,
            employeeName: o.employeeId ? (board.rolesById[o.employeeId]?.displayName || '—') : null,
            expiresAt: o.expiresAt || null,
        }));

    const rules = Object.values(board.rules || {}).map(r => ({
        workshopTypeId: r.workshopTypeId,
        workshopName: board.typesById[r.workshopTypeId]?.name || 'סדנה',
        ruleType: r.ruleType,
        minInstructors: r.minInstructors,
        // SIMPLE (legacy / ceramics)
        participantsPerInstructor: r.participantsPerInstructor,
        parentChildParticipantsPerInstructor: r.parentChildParticipantsPerInstructor,
        // TUFTING
        maxPeoplePerInstructor: r.maxPeoplePerInstructor,
        maxPairsMixed: r.maxPairsMixed,
        maxPairsOnly: r.maxPairsOnly,
        // CANDLES
        maxStationsPerInstructor: r.maxStationsPerInstructor,
        maxPairStations: r.maxPairStations,
        // TOTAL_CAP (jewelry, charms)
        maxAdults: r.maxAdults,
        maxChildren: r.maxChildren,
    }));

    return {
        monthKey,
        permissions: {
            manageEmployeeSystem: getRolePermissionValue(role, 'manageEmployeeSystem'),
            viewTeamSchedule: getRolePermissionValue(role, 'viewTeamSchedule'),
            manageEmployees: getRolePermissionValue(role, 'manageEmployees'),
            manageRules: getRolePermissionValue(role, 'manageRules'),
            manageScheduling: getRolePermissionValue(role, 'manageScheduling'),
            manageRates: canSeeRates,
            manageTemplates: getRolePermissionValue(role, 'manageTemplates'),
            manageRoles: canManageRoles,
            editTimeEntries: getRolePermissionValue(role, 'editTimeEntries'),
        },
        employees: withTrainings(employees, trainingCatalog),
        addonTrainings: trainingList(trainingCatalog),
        pendingVacationsCount: canManageEmployees ? pendingVacationsTotal + availabilityRequests.length : 0,
        availabilityRequests: availabilityRequests.map(r => ({
            ...r, employeeName: board.rolesById[r.employeeId]?.displayName || '—',
        })),
        workshopTypes: Object.values(board.typesById).map(t => ({ ...t, studioAfterMinutes: candlesTypeIds.has(t.id) ? 60 : 30 })),
        studioJobs,
        workTypes: WORK_TYPES.map(value => ({ value, label: WORK_TYPE_LABELS[value] })),
        taskTypes: TASK_TYPES.map(value => ({ value, label: TASK_LABELS[value] })),
        roleTypes: ROLE_TYPES.map(rt => ({ value: rt, label: ROLE_TYPE_LABELS[rt] })),
        ...(canManageRoles ? {
            permissionKeys: PERMISSION_KEYS,
            permissionLabels: PERMISSION_LABELS,
            permissionGroups: PERMISSION_GROUPS,
        } : {}),
        days,
        submissions,
        monthVacations: (monthVacationsRaw || []).map(v => ({
            ...v,
            employeeName: board.rolesById[v.employeeId]?.displayName || '—',
        })),
        tracker,
        openOffers,
        rules,
        settings: {
            deadlineDaysBeforeMonthEnd: settings.deadlineDaysBeforeMonthEnd,
            monthsAheadAllowed: settings.monthsAheadAllowed,
            defaultMinShiftsPerWeek: settings.defaultMinShiftsPerWeek,
            defaultRequiredAfternoonEveningPerWeek: settings.defaultRequiredAfternoonEveningPerWeek,
            requiredFridaysPerMonth: settings.requiredFridaysPerMonth,
            requiredSaturdaysPerMonth: settings.requiredSaturdaysPerMonth,
            defaultMinShiftHours: settings.defaultMinShiftHours,
            defaultShiftStart: settings.defaultShiftStart,
            defaultShiftEnd: settings.defaultShiftEnd,
            bonusUnlockEnabled: settings.bonusUnlockEnabled,
            autoApproveShifts: settings.autoApproveShifts,
            blockedDates: settings.blockedDates,
            promotedDates: settings.promotedDates,
            holidays: settings.holidays,
            dayNotes: settings.dayNotes,
            sketchSewingDays: settings.sketchSewingDays,
        },
        serverNow: new Date().toISOString(),
    };
});

// ---------------------------------------------------------------------------
// Employee profile management
// ---------------------------------------------------------------------------

const PROFILE_FIELDS = ['displayName', 'phone', 'color', 'seniority', 'isTrainee', 'active', 'minShiftsPerWeek', 'minShiftHours', 'requiredFridaysPerMonth', 'requiredSaturdaysPerMonth', 'priorityRank', 'roleType'];
const RATE_FIELDS = ['rateStudio', 'rateInstruction', 'rateWool'];

/** Normalize workshop multi-ref ids for a CMS write (strings only). */
function skillIdsForWrite(skillIds) {
    return (Array.isArray(skillIds) ? skillIds : [])
        .map(id => String(id || '').trim())
        .filter(Boolean);
}

/** Multi-reference fields must use replaceReferences — wixData.update ignores them. */
async function applyEmployeeSkills(roleId, skillIds) {
    await wixData.replaceReferences('Dashboard_Roles', 'skills', roleId, skillIdsForWrite(skillIds), SA);
}

/**
 * Merge a patch onto an existing CMS row.
 * Wix update() drops any property omitted from the item — so we must start from
 * the full existing row. Multi-ref `skills` is stripped (handled separately).
 */
function mergeRoleRowForUpdate(existing, patchRow) {
    const row = { ...existing, ...patchRow };
    delete row.skills;
    if (row.connectedStaff) row.connectedStaff = refId(row.connectedStaff) || row.connectedStaff;
    if (row.userId) row.userId = refId(row.userId) || row.userId;
    return row;
}

/** Build a partial Dashboard_Roles row — only touched scalar fields, never spread a full get(). */
function buildEmployeePatchRow(roleId, patch, { callerRole, permissions } = {}) {
    const row = { _id: roleId };
    for (const field of PROFILE_FIELDS) {
        if (patch[field] !== undefined) row[field] = patch[field];
    }
    if (patch.roleType !== undefined && !ROLE_TYPES.includes(patch.roleType)) {
        throw new Error('BAD_REQUEST: roleType לא תקין.');
    }
    if (RATE_FIELDS.some(f => patch[f] !== undefined)) {
        if (!getRolePermissionValue(callerRole, 'manageRates')) throw new Error('PERMISSION_DENIED:manageRates');
        for (const field of RATE_FIELDS) {
            if (patch[field] !== undefined) row[field] = patch[field];
        }
    }
    if (permissions && typeof permissions === 'object') {
        if (!getRolePermissionValue(callerRole, 'manageRoles')) throw new Error('PERMISSION_DENIED:manageRoles');
        for (const key of PERMISSION_KEYS) {
            if (permissions[key] !== undefined) row[key] = !!permissions[key];
        }
    }
    return row;
}

async function persistEmployeePatch(roleId, patch, { callerRole, permissions } = {}) {
    const existing = await wixData.get('Dashboard_Roles', roleId, SA).catch(() => null);
    if (!existing) throw new Error('NOT_FOUND: העובד/ת לא נמצא/ה.');

    const patchRow = buildEmployeePatchRow(roleId, patch, { callerRole, permissions });
    const row = mergeRoleRowForUpdate(existing, patchRow);
    await wixData.update('Dashboard_Roles', row, SA);
    if (Array.isArray(patch.skillIds)) {
        await applyEmployeeSkills(roleId, patch.skillIds);
    }
    if (Array.isArray(patch.trainingIds)) await saveTrainings(roleId, patch.trainingIds);
}

/**
 * Paid WorkshopOrders "groups" (client/participant records) for one workshop
 * type on one day — powers the expandable detail in the day panel's
 * "תפוסת סדנאות" grid. Kept intentionally light (no sketches/legacy-booking
 * merge) — the full order-management pipeline lives in dashboardService.web.js.
 */
export const getWorkshopOrderGroups = webMethod(Permissions.SiteMember, async (dateKey, workshopTypeId, sessionStart) => {
    await assertEmployeeAccess('manageScheduling');
    if (!dateKey || !workshopTypeId) throw new Error('BAD_REQUEST: חסרים פרטים.');

    const { serviceIdToTypeId } = await loadWorkshopTypeMap();
    const serviceIds = Object.entries(serviceIdToTypeId)
        .filter(([, typeId]) => typeId === workshopTypeId)
        .map(([serviceId]) => serviceId);
    if (!serviceIds.length) return [];

    const start = new Date(`${dateKey}T00:00:00Z`);
    start.setUTCDate(start.getUTCDate() - 1);
    const end = new Date(`${dateKey}T23:59:59Z`);
    end.setUTCDate(end.getUTCDate() + 1);

    const [paidRes, manualPendingRes] = await Promise.all([
        wixData.query('WorkshopOrders')
            .eq('status', 'paid')
            .hasSome('serviceId', serviceIds)
            .ge('workshopStart', start).le('workshopStart', end)
            .limit(200).find(SA).catch(() => ({ items: [] })),
        wixData.query('WorkshopOrders')
            .eq('manualOrder', true)
            .eq('status', 'pending_payment')
            .hasSome('serviceId', serviceIds)
            .ge('workshopStart', start).le('workshopStart', end)
            .limit(100).find(SA).catch(() => ({ items: [] })),
    ]);

    const seenIds = new Set();
    const combinedItems = [...(paidRes.items || []), ...(manualPendingRes.items || [])].filter(o => {
        if (!o?._id || seenIds.has(o._id)) return false;
        seenIds.add(o._id);
        return true;
    });

    const sessionKey = sessionStart ? canonicalSessionKey(sessionStart) : null;
    const orders = combinedItems
        .filter(o => !o.cancelledAt && toDateKey(o.workshopStart) === dateKey)
        .filter(o => !sessionKey || canonicalSessionKey(o.workshopStart) === sessionKey);
    for (const o of orders) {
        if (o.status !== 'pending_payment' || !o.paymentLinkId) continue;
        const activated = await reconcileManualPaymentLinkOrder(o).catch(() => false);
        if (activated) {
            o.status = 'paid';
            o.paymentLinkStatus = 'PAID';
            o.paidTotal = o.paidTotal || o.basePrice || 0;
        }
    }
    const [details, cupLabels] = await Promise.all([
        getOrdersGroupDetails(orders).catch(() => ({})),
        loadCupLabels(orders).catch(() => ({})),
    ]);
    const paidGroups = orders.map(o => {
        const x = details[o._id] || {};
        const unpaid = o.status !== 'paid';
        return {
            id: o._id,
            orderId: o._id,
            workshopType: o.workshopType || '',
            extraCandleCount: o.extraCandleCount || 0,
            cups: (x.cups || []).map((c, i) => ({ ...c, label: cupLabels[o._id]?.[i]?.label || '' })),
            organizerName: x.name || o.organizerName || 'ללא שם',
            organizerPhone: x.phone || o.organizerPhone || '',
            organizerEmail: x.email || o.organizerEmail || '',
            adults: o.adults || 0,
            children: o.children || 0,
            paidTotal: unpaid ? (o.basePrice || 0) : (x.paidTotal ?? paidAmountOf(o)),
            paidDiscount: x.paidDiscount || 0,
            couponCode: x.couponCode || '',
            couponName: x.couponName || '',
            promoCoupon: x.promoCoupon || null,
            customerNotes: x.customerNotes ?? (o.customerNotes || ''),
            internalNotes: x.internalNotes ?? (o.internalNotes || ''),
            notes: o.customerNotes || o.internalNotes || '',
            sketches: x.sketches || [],
            rugCount: x.rugCount || 0,
            orderNumber: x.orderNumber || '',
            checkedInAt: x.checkedInAt || null,
            participants: x.participants || [],
            unpaid,
            statusLabel: unpaid ? 'לא פעילה · טרם שולם' : '',
            manualOrder: !!o.manualOrder,
            paymentLinkId: o.paymentLinkId || '',
            paymentLinkUrl: o.paymentLinkUrl || '',
            paymentLinkStatus: o.paymentLinkStatus || '',
        };
    });
    return paidGroups;
});

/** Manager note on a workshop order (shown in the calendar and the orders dashboard). */
export const saveOrderInternalNote = webMethod(Permissions.SiteMember, async (orderId, text) => {
    const { role } = await assertEmployeeAccess('manageScheduling');
    if (!orderId || typeof orderId !== 'string' || orderId.startsWith('bk:')) throw new Error('BAD_REQUEST: להזמנה זו אין רשומה במערכת.');
    const note = String(text || '').trim().slice(0, 2000);
    const order = await wixData.get('WorkshopOrders', orderId, SA).catch(() => null);
    if (!order) throw new Error('NOT_FOUND: ההזמנה לא נמצאה.');
    await wixData.update('WorkshopOrders', { ...order, internalNotes: note }, SA);
    await logOrderAction(orderId, 'הערה פנימית עודכנה מלוח השיבוץ', role.displayName || undefined).catch(() => null);
    return { ok: true, internalNotes: note };
});

/** Atomic employee save — profile, skills, rates, and optional permissions in one CMS write. */
export const saveEmployeeAdmin = webMethod(Permissions.SiteMember, async (roleId, patch, permissions) => {
    const { role } = await assertEmployeeAccess('manageEmployees');
    if (!roleId || !patch || typeof patch !== 'object') throw new Error('BAD_REQUEST: חסרים פרטים.');

    const exists = await wixData.get('Dashboard_Roles', roleId, SA).catch(() => null);
    if (!exists) throw new Error('NOT_FOUND: העובד/ת לא נמצא/ה.');

    await persistEmployeePatch(roleId, patch, { callerRole: role, permissions });
    await publishSchedulingUpdate('employee-updated', { roleId });
    // console.log(`[staffAdminService] saveEmployeeAdmin: ${roleId} by ${role._id}`, {
//         skills: Array.isArray(patch.skillIds) ? skillIdsForWrite(patch.skillIds).length : 'unchanged',
//     });
    return { ok: true };
});

/** Lists an employee's future (not-yet-passed) shifts/availability rows, for the deactivation confirm dialog. */
export const listEmployeeUpcomingShifts = webMethod(Permissions.SiteMember, async (roleId) => {
    await assertEmployeeAccess('manageEmployees');
    if (!roleId) throw new Error('BAD_REQUEST: חסר מזהה עובד/ת.');

    const todayKey = toDateKey(new Date());
    const result = await wixData.query('AvailabilitySubmissions')
        .eq('employeeId', roleId)
        .ne('status', SUBMISSION_STATUS.REJECTED)
        .ascending('date')
        .limit(1000)
        .find(SA);

    const shifts = (result.items || [])
        .map(s => ({
            id: s._id,
            dateKey: toDateKey(s.date),
            startTime: s.startTime || '',
            endTime: s.endTime || '',
            status: s.status,
        }))
        .filter(s => s.dateKey >= todayKey)
        .sort((a, b) => a.dateKey.localeCompare(b.dateKey));

    return { ok: true, shifts };
});

/** Bulk-removes all future shifts/availability rows for an employee (used when deactivating a profile). */
export const removeEmployeeUpcomingShifts = webMethod(Permissions.SiteMember, async (roleId) => {
    const { role } = await assertEmployeeAccess('manageEmployees');
    if (!roleId) throw new Error('BAD_REQUEST: חסר מזהה עובד/ת.');

    const todayKey = toDateKey(new Date());
    const result = await wixData.query('AvailabilitySubmissions')
        .eq('employeeId', roleId)
        .ne('status', SUBMISSION_STATUS.REJECTED)
        .limit(1000)
        .find(SA);

    const toRemove = (result.items || []).filter(s => toDateKey(s.date) >= todayKey);
    await Promise.all(toRemove.map(s => wixData.remove('AvailabilitySubmissions', s._id, SA).catch(() => null)));

    await publishSchedulingUpdate('employee-shifts-removed', { roleId, count: toRemove.length });
    // console.log(`[staffAdminService] removeEmployeeUpcomingShifts: ${roleId} removed=${toRemove.length} by ${role._id}`);
    return { ok: true, removed: toRemove.length };
});

/** Persists manual employee list order via priorityRank (1 = first). */
export const reorderEmployees = webMethod(Permissions.SiteMember, async (roleIds) => {
    const { role } = await assertEmployeeAccess('manageEmployees');
    if (!Array.isArray(roleIds) || !roleIds.length) {
        throw new Error('BAD_REQUEST: חסרה רשימת עובדים לסידור.');
    }
    const unique = [...new Set(roleIds.map(id => String(id || '').trim()).filter(Boolean))];
    // Single query for all existing rows instead of N wixData.get() calls,
    // then a single bulkUpdate instead of N sequential wixData.update() calls.
    const { items: existingRows } = await wixData.query('Dashboard_Roles')
        .hasSome('_id', unique)
        .limit(Math.min(unique.length, 1000))
        .find(SA);
    const existingById = new Map(existingRows.map(row => [row._id, row]));
    const rank = new Map(unique.map((roleId, index) => [roleId, index + 1]));
    const rows = unique
        .map(roleId => existingById.get(roleId))
        .filter(Boolean)
        .map(existing => mergeRoleRowForUpdate(existing, {
            _id: existing._id,
            priorityRank: rank.get(existing._id),
        }));
    if (rows.length) await wixData.bulkUpdate('Dashboard_Roles', rows, SA);
    await publishSchedulingUpdate('employees-reordered', { count: unique.length });
    // console.log(`[staffAdminService] reorderEmployees: ${unique.length} rows by ${role._id}`);
    return { ok: true, roleIds: unique };
});

export const updateEmployeeProfile = webMethod(Permissions.SiteMember, async (roleId, patch) => {
    const { role } = await assertEmployeeAccess('manageEmployees');
    if (!roleId || !patch || typeof patch !== 'object') throw new Error('BAD_REQUEST: חסרים פרטים.');

    const exists = await wixData.get('Dashboard_Roles', roleId, SA).catch(() => null);
    if (!exists) throw new Error('NOT_FOUND: העובד/ת לא נמצא/ה.');

    await persistEmployeePatch(roleId, patch, { callerRole: role });
    await publishSchedulingUpdate('employee-updated', { roleId });
    // console.log(`[staffAdminService] updateEmployeeProfile: ${roleId} by ${role._id}`);
    return { ok: true };
});

/** Updates granular permission flags on a Dashboard_Roles row. Gated by manageRoles. */
export const updateEmployeePermissions = webMethod(Permissions.SiteMember, async (roleId, permissions) => {
    const { role } = await assertEmployeeAccess('manageRoles');
    if (!roleId || !permissions || typeof permissions !== 'object') throw new Error('BAD_REQUEST: חסרים פרטים.');

    const exists = await wixData.get('Dashboard_Roles', roleId, SA).catch(() => null);
    if (!exists) throw new Error('NOT_FOUND: העובד/ת לא נמצא/ה.');

    const patchRow = { _id: roleId };
    for (const key of PERMISSION_KEYS) {
        if (permissions[key] !== undefined) patchRow[key] = !!permissions[key];
    }
    const row = mergeRoleRowForUpdate(exists, patchRow);

    await wixData.update('Dashboard_Roles', row, SA);
    await publishSchedulingUpdate('employee-permissions-updated', { roleId });
    // console.log(`[staffAdminService] updateEmployeePermissions: ${roleId} by ${role._id}`);
    return { ok: true };
});

// ---------------------------------------------------------------------------
// Wix Bookings Staff — load, link, onboard
// ---------------------------------------------------------------------------

/**
 * Lists Wix Bookings staff member IDs for matching against Dashboard_Roles.connectedStaff.
 * Gated by manageEmployees.
 */
export const listBookingStaff = webMethod(Permissions.SiteMember, async () => {
    const { role: caller } = await assertEmployeeAccess('manageEmployees');
    const canSeeRates = getRolePermissionValue(caller, 'manageRates');
    const canManageRoles = getRolePermissionValue(caller, 'manageRoles');

    const [staffList, allRolesResult, linkedResult] = await Promise.all([
        loadAllBookingStaffMembers().catch((err) => {
            console.error('[staffAdminService] listBookingStaff query failed:', err?.message || err);
            throw new Error('LOAD_FAILED: לא ניתן לטעון את רשימת הצוות מ-Wix Bookings.');
        }),
        wixData.query('Dashboard_Roles').limit(1000).find(SA).catch(() => ({ items: [] })),
        wixData.query('Dashboard_Roles')
            .isNotEmpty('connectedStaff')
            .limit(1000).find(SA).catch(() => ({ items: [] })),
    ]);

    const bookingStaffIdSet = buildBookingStaffIdSet(staffList);

    const roleByStaffId = {};
    for (const r of (linkedResult.items || [])) {
        const staffId = refId(r.connectedStaff);
        if (staffId) roleByStaffId[staffId] = r;
    }

    const staffIds = staffList.map(s => s._id).filter(Boolean);
    const [rolesWithSkills, trainingCatalog] = await Promise.all([attachSkillsToRoles(allRolesResult.items || []), loadTrainingCatalog()]);
    const allEmployees = withTrainings(rolesWithSkills
        .map(r => mapEmployeeForAdmin(r, canSeeRates, canManageRoles, bookingStaffIdSet))
        .sort((a, b) => (a.priorityRank ?? 999) - (b.priorityRank ?? 999)
            || a.displayName.localeCompare(b.displayName, 'he')), trainingCatalog);

    return {
        staffIds,
        allEmployees,
        staff: staffList.map((s) => {
            const linkedRole = roleByStaffId[s._id];
            return {
                staffId: s._id,
                name: s.name || '',
                email: s.email || '',
                phone: s.phone || '',
                linked: !!linkedRole,
                roleId: linkedRole?._id || null,
            };
        }),
    };
});

/**
 * Links (or re-links) an existing Wix Bookings staff member to a
 * Dashboard_Roles profile. Staff-supplied fields (name/phone) seed the
 * defaults; the manager can override them via `patch`. roleType selection
 * applies ROLE_TYPE_PRESETS as the permission baseline — explicit permission
 * overrides in `patch.permissions` only take effect if the caller also holds
 * manageRoles, so a manageEmployees-only admin can onboard staff but not
 * grant sensitive access.
 */
export const linkEmployeeStaff = webMethod(Permissions.SiteMember, async (staffId, patch) => {
    const { role: caller } = await assertEmployeeAccess('manageEmployees');
    if (!staffId) throw new Error('BAD_REQUEST: חסר מזהה עובד/ת מ-Wix Bookings.');

    let staffInfo = null;
    try {
        const response = await queryStaffMembers({ filter: { _id: staffId }, cursorPaging: { limit: 1 } }, {});
        staffInfo = response?.staffMembers?.[0] || null;
    } catch (err) {
        console.warn('[staffAdminService] linkEmployeeStaff: could not fetch staff defaults:', err?.message || err);
    }

    if (patch?.roleId) {
        const targetRow = await wixData.get('Dashboard_Roles', patch.roleId, SA).catch(() => null);
        if (!targetRow) throw new Error('NOT_FOUND: העובד/ת לא נמצא/ה.');

        const dup = await wixData.query('Dashboard_Roles')
            .eq('connectedStaff', staffId)
            .ne('_id', patch.roleId)
            .limit(1000).find(SA).catch(() => ({ items: [] }));
        if (dup.items?.some(r => r.active !== false)) {
            throw new Error('CONFLICT: העובד/ת הזה/ו כבר מחובר/ת לפרופיל פעיל אחר.');
        }

        const savedRow = mergeRoleRowForUpdate(targetRow, {
            connectedStaff: staffId,
            displayName: String(patch?.displayName || '').trim() || targetRow.displayName || staffInfo?.name || 'עובד/ת',
            phone: patch?.phone !== undefined ? patch.phone : (staffInfo?.phone || targetRow.phone || ''),
            userEmail: patch?.userEmail !== undefined ? patch.userEmail : (staffInfo?.email || targetRow.userEmail || null),
        });
        const saved = await wixData.update('Dashboard_Roles', savedRow, SA);
        await publishSchedulingUpdate('employee-linked', { roleId: saved._id, staffId });
        // console.log(`[staffAdminService] linkEmployeeStaff: staff=${staffId} → existing role=${saved._id} by ${caller._id}`);
        return { ok: true, roleId: saved._id };
    }

    const roleType = ROLE_TYPES.includes(patch?.roleType) ? patch.roleType : 'Employee';
    const canManageRoles = getRolePermissionValue(caller, 'manageRoles');
    const permissionOverrides = canManageRoles && patch?.permissions && typeof patch.permissions === 'object'
        ? patch.permissions
        : {};
    const permissions = buildPermissionsFromPreset(roleType, permissionOverrides);

    const existing = await wixData.query('Dashboard_Roles')
        .eq('connectedStaff', staffId).limit(1).find(SA);
    const existingRow = existing.items?.[0] || null;
    if (existingRow && existingRow.active !== false) {
        throw new Error('CONFLICT: העובד/ת הזה/ו כבר מחובר/ת לפרופיל פעיל.');
    }

    // Prevent linking the same Wix member to a second active profile.
    if (patch?.userEmail) {
        const dupEmail = await wixData.query('Dashboard_Roles')
            .eq('userEmail', patch.userEmail).ne('active', false).limit(1).find(SA).catch(() => ({ items: [] }));
        if (dupEmail.items?.some(r => r._id !== existingRow?._id)) {
            throw new Error('CONFLICT: כתובת האימייל הזו מחוברת כבר לפרופיל פעיל אחר.');
        }
    }

    const displayName = String(patch?.displayName || '').trim() || staffInfo?.name || existingRow?.displayName || 'עובד/ת';
    const phone = patch?.phone !== undefined ? patch.phone : (staffInfo?.phone || existingRow?.phone || '');
    const userEmail = patch?.userEmail !== undefined ? patch.userEmail : (staffInfo?.email || existingRow?.userEmail || null);

    const baseRow = existingRow || { connectedStaff: staffId };
    const savedRow = {
        ...baseRow,
        connectedStaff: staffId,
        displayName,
        phone,
        userEmail,
        roleType,
        active: true,
        isTrainee: roleType === 'Trainee',
        color: patch?.color || baseRow.color || null,
        seniority: patch?.seniority || baseRow.seniority || '',
        priorityRank: patch?.priorityRank ?? baseRow.priorityRank ?? null,
        minShiftsPerWeek: patch?.minShiftsPerWeek ?? baseRow.minShiftsPerWeek ?? null,
        minShiftHours: patch?.minShiftHours ?? baseRow.minShiftHours ?? null,
        requiredFridaysPerMonth: patch?.requiredFridaysPerMonth ?? baseRow.requiredFridaysPerMonth ?? null,
        requiredSaturdaysPerMonth: patch?.requiredSaturdaysPerMonth ?? baseRow.requiredSaturdaysPerMonth ?? null,
        ...permissions,
    };

    const saved = existingRow
        ? await wixData.update('Dashboard_Roles', savedRow, SA)
        : await wixData.insert('Dashboard_Roles', savedRow, SA);

    await publishSchedulingUpdate('employee-linked', { roleId: saved._id, staffId });
    // console.log(`[staffAdminService] linkEmployeeStaff: staff=${staffId} role=${saved._id} by ${caller._id}`);
    return { ok: true, roleId: saved._id };
});

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Bookings requires an international-format phone; local IL numbers (05x…) become +9725x…. */
function bookingsPhone(phone) {
    const raw = String(phone || '').trim();
    if (!raw) return '';
    const digits = raw.replace(/\D/g, '');
    if (raw.startsWith('+')) return `+${digits}`;
    if (digits.startsWith('972')) return `+${digits}`;
    if (digits.startsWith('0')) return `+972${digits.slice(1)}`;
    return digits;
}

/** Creates a Wix Bookings staff member; retries without phone when Bookings rejects its format. */
async function createBookingsStaff({ name, email, phone }) {
    const create = auth.elevate(staffMembers.createStaffMember);
    const base = { name: name.slice(0, 40), ...(email ? { email } : {}) };
    const intlPhone = bookingsPhone(phone);
    try {
        return await create({ ...base, ...(intlPhone ? { phone: intlPhone } : {}) }, { serviceProvider: true });
    } catch (err) {
        if (!intlPhone) throw err;
        console.warn('[staffAdminService] createStaffMember with phone failed, retrying without:', err?.message || err);
        return create(base, { serviceProvider: true });
    }
}

async function deleteBookingsStaff(staffId) {
    if (!staffId || typeof staffMembers.deleteStaffMember !== 'function') return;
    await auth.elevate(staffMembers.deleteStaffMember)(staffId).catch((err) => {
        console.error('[staffAdminService] rollback deleteStaffMember failed:', staffId, err?.message || err);
    });
}

function numOrNull(v) {
    const n = Number(v);
    return v === '' || v === null || v === undefined || !Number.isFinite(n) ? null : n;
}

/**
 * Creates a new employee end-to-end: Wix Bookings staff member (createStaffMember)
 * + Dashboard_Roles row linked via connectedStaff, with profile, quota, skills,
 * rates (manageRates) and role-preset permissions (overrides need manageRoles).
 * With `input.roleId`, creates the Bookings staff for an existing unlinked profile instead.
 */
export const createEmployee = webMethod(Permissions.SiteMember, async (input) => {
    const { role: caller } = await assertEmployeeAccess('manageEmployees');
    if (!input || typeof input !== 'object') throw new Error('BAD_REQUEST: חסרים פרטים.');

    if (input.roleId) {
        const row = await wixData.get('Dashboard_Roles', input.roleId, SA).catch(() => null);
        if (!row) throw new Error('NOT_FOUND: העובד/ת לא נמצא/ה.');
        if (refId(row.connectedStaff)) throw new Error('CONFLICT: הפרופיל כבר מחובר ל-Bookings.');
        const staff = await createBookingsStaff({
            name: String(row.displayName || 'עובד/ת').trim(),
            email: EMAIL_RE.test(row.userEmail || '') ? row.userEmail : '',
            phone: row.phone,
        }).catch((err) => { throw new Error(`BOOKINGS_FAILED: יצירת העובד/ת ב-Wix Bookings נכשלה (${err?.message || err}).`); });
        await wixData.update('Dashboard_Roles', mergeRoleRowForUpdate(row, { connectedStaff: staff._id }), SA);
        await publishSchedulingUpdate('employee-linked', { roleId: row._id, staffId: staff._id });
        return { ok: true, roleId: row._id, staffId: staff._id };
    }

    const displayName = String(input.displayName || '').trim();
    if (!displayName) throw new Error('BAD_REQUEST: יש להזין שם עובד/ת.');
    if (displayName.length > 40) throw new Error('BAD_REQUEST: השם ארוך מדי (עד 40 תווים).');
    const userEmail = String(input.userEmail || '').trim().toLowerCase() || null;
    if (userEmail && !EMAIL_RE.test(userEmail)) throw new Error('BAD_REQUEST: כתובת האימייל אינה תקינה.');
    const phone = String(input.phone || '').trim();
    const roleType = ROLE_TYPES.includes(input.roleType) ? input.roleType : 'Employee';

    if (userEmail) {
        const dup = await wixData.query('Dashboard_Roles').eq('userEmail', userEmail).ne('active', false)
            .limit(1).find(SA).catch(() => ({ items: [] }));
        if (dup.items?.length) throw new Error('CONFLICT: כתובת האימייל הזו כבר משויכת לעובד/ת פעיל/ה.');
    }

    const canManageRoles = getRolePermissionValue(caller, 'manageRoles');
    const overrides = canManageRoles && input.permissions && typeof input.permissions === 'object' ? input.permissions : {};
    const permissions = buildPermissionsFromPreset(roleType, overrides);

    let staff;
    try {
        staff = await createBookingsStaff({ name: displayName, email: userEmail, phone });
    } catch (err) {
        console.error('[staffAdminService] createEmployee: createStaffMember failed:', err?.message || err);
        throw new Error(`BOOKINGS_FAILED: יצירת העובד/ת ב-Wix Bookings נכשלה (${err?.message || err}).`);
    }
    if (!staff?._id) throw new Error('BOOKINGS_FAILED: Wix Bookings לא החזיר מזהה עובד/ת.');

    const row = {
        connectedStaff: staff._id,
        displayName,
        phone,
        userEmail,
        roleType,
        active: true,
        isTrainee: roleType === 'Trainee' || !!input.isTrainee,
        color: input.color || null,
        seniority: String(input.seniority || ''),
        priorityRank: numOrNull(input.priorityRank),
        minShiftsPerWeek: numOrNull(input.minShiftsPerWeek),
        minShiftHours: numOrNull(input.minShiftHours),
        requiredFridaysPerMonth: numOrNull(input.requiredFridaysPerMonth),
        requiredSaturdaysPerMonth: numOrNull(input.requiredSaturdaysPerMonth),
        ...permissions,
    };
    if (getRolePermissionValue(caller, 'manageRates')) {
        for (const f of RATE_FIELDS) row[f] = numOrNull(input[f]);
    }

    let saved;
    try {
        // onStaffMemberCreated may already have inserted a default row for this staff: reuse it.
        const pre = await wixData.query('Dashboard_Roles').eq('connectedStaff', staff._id).find(SA);
        saved = pre.items?.length
            ? await wixData.update('Dashboard_Roles', mergeRoleRowForUpdate(pre.items[0], row), SA)
            : await wixData.insert('Dashboard_Roles', row, SA);
        // Event may have inserted between the check and the insert: drop duplicates.
        const post = await wixData.query('Dashboard_Roles').eq('connectedStaff', staff._id).find(SA);
        for (const dup of (post.items || [])) {
            if (dup._id !== saved._id) await wixData.remove('Dashboard_Roles', dup._id, SA).catch(() => {});
        }
    } catch (err) {
        await deleteBookingsStaff(staff._id);
        throw new Error(`SAVE_FAILED: שמירת העובד/ת ב-CMS נכשלה (${err?.message || err}).`);
    }
    if (Array.isArray(input.skillIds) && input.skillIds.length) {
        await applyEmployeeSkills(saved._id, input.skillIds).catch((err) => {
            console.error('[staffAdminService] createEmployee: skills write failed:', err?.message || err);
        });
    }
    await publishSchedulingUpdate('employee-created', { roleId: saved._id, staffId: staff._id });
    return { ok: true, roleId: saved._id, staffId: staff._id };
});

// ---------------------------------------------------------------------------
// Scheduling rules + day flags + holidays
// ---------------------------------------------------------------------------

export const updateSchedulingRule = webMethod(Permissions.SiteMember, async (workshopTypeId, patch) => {
    const { role } = await assertEmployeeAccess('manageRules');
    if (!workshopTypeId) throw new Error('BAD_REQUEST: חסר workshopTypeId.');

    const num = (v) => (Number(v) > 0 ? Number(v) : undefined);
    // Only the numeric fields relevant to the workshop's ruleType are ever sent by the
    // UI for a given save, so this stays generic across SIMPLE/TUFTING/CANDLES/TOTAL_CAP.
    const fields = {
        minInstructors: num(patch?.minInstructors),
        participantsPerInstructor: num(patch?.participantsPerInstructor),
        parentChildParticipantsPerInstructor: num(patch?.parentChildParticipantsPerInstructor),
        maxPeoplePerInstructor: num(patch?.maxPeoplePerInstructor),
        maxPairsMixed: num(patch?.maxPairsMixed),
        maxPairsOnly: num(patch?.maxPairsOnly),
        maxStationsPerInstructor: num(patch?.maxStationsPerInstructor),
        maxPairStations: num(patch?.maxPairStations),
        maxAdults: num(patch?.maxAdults),
        maxChildren: num(patch?.maxChildren),
    };

    const existing = await wixData.query('SchedulingRules')
        .eq('workshopTypeId', workshopTypeId).limit(1).find(SA).catch(() => ({ items: [] }));

    if (existing.items?.[0]) {
        const row = existing.items[0];
        for (const [k, v] of Object.entries(fields)) if (v !== undefined) row[k] = v;
        await wixData.update('SchedulingRules', row, SA);
    } else {
        const { typesById } = await loadWorkshopTypeMap();
        const ruleType = DEFAULT_RULE_TYPE_BY_WORKSHOP_ID[workshopTypeId] || RULE_TYPES.SIMPLE;
        const defaults = RULE_DEFAULTS[ruleType] || RULE_DEFAULTS[RULE_TYPES.SIMPLE];
        const row = { workshopTypeId, workshopName: typesById[workshopTypeId]?.name || 'סדנה', ruleType, active: true };
        for (const [k, fallback] of Object.entries(defaults)) row[k] = fields[k] || fallback;
        await wixData.insert('SchedulingRules', row, SA);
    }
    await publishSchedulingUpdate('rules-updated', { workshopTypeId });
    // console.log(`[staffAdminService] updateSchedulingRule: ${workshopTypeId} by ${role._id}`);
    return { ok: true };
});

async function updateSettingsList(listField, dateKey, on) {
    const result = await wixData.query('AvailabilitySettings')
        .eq('settingKey', 'default').limit(1).find(SA);
    const row = result.items?.[0];
    if (!row) throw new Error('NOT_FOUND: שורת AvailabilitySettings לא נמצאה.');

    let list = [];
    try { list = JSON.parse(row[listField] || '[]'); } catch (_) { list = []; }
    if (!Array.isArray(list)) list = [];

    const has = list.includes(dateKey);
    if (on && !has) list.push(dateKey);
    if (!on && has) list = list.filter(d => d !== dateKey);

    await wixData.update('AvailabilitySettings', { ...row, [listField]: JSON.stringify(list.sort()) }, SA);
}

/** Blocks/unblocks or promotes/unpromotes a day for submissions. */
export const updateDayFlags = webMethod(Permissions.SiteMember, async (dateKey, flags) => {
    const { role } = await assertEmployeeAccess('manageRules');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey || '')) throw new Error('BAD_REQUEST: תאריך לא תקין.');

    if (flags?.blocked !== undefined) await updateSettingsList('blockedDates', dateKey, !!flags.blocked);
    if (flags?.promoted !== undefined) await updateSettingsList('promotedDates', dateKey, !!flags.promoted);

    await publishSchedulingUpdate('day-flags-updated', { dateKey });
    // console.log(`[staffAdminService] updateDayFlags: ${dateKey} ${JSON.stringify(flags)} by ${role._id}`);
    return { ok: true };
});

const HOLIDAY_MODES = ['', 'CLOSED', 'SHORT'];

export const updateHolidays = webMethod(Permissions.SiteMember, async (holidays) => {
    const { role } = await assertEmployeeAccess('manageRules');
    const clean = (Array.isArray(holidays) ? holidays : [])
        .filter(h => h && /^\d{4}-\d{2}-\d{2}$/.test(h.date))
        .map(h => ({
            date: h.date,
            name: String(h.name || '').slice(0, 80),
            hebcalId: String(h.hebcalId || ''),
            mode: HOLIDAY_MODES.includes(h.mode) ? h.mode : '',
            shortStart: /^\d{2}:\d{2}$/.test(h.shortStart || '') ? h.shortStart : '',
            shortEnd: /^\d{2}:\d{2}$/.test(h.shortEnd || '') ? h.shortEnd : '',
        }));

    const result = await wixData.query('AvailabilitySettings')
        .eq('settingKey', 'default').limit(1).find(SA);
    const row = result.items?.[0];
    if (!row) throw new Error('NOT_FOUND: שורת AvailabilitySettings לא נמצאה.');

    await wixData.update('AvailabilitySettings', { ...row, holidays: JSON.stringify(clean) }, SA);
    await publishSchedulingUpdate('holidays-updated', {});
    // console.log(`[staffAdminService] updateHolidays: ${clean.length} entries by ${role._id}`);
    return { ok: true };
});

/** Sets a single date's holiday mode (CLOSED/SHORT/regular) + short-day hours; used from the day-detail panel. */
export const setHolidayMode = webMethod(Permissions.SiteMember, async (dateKey, mode, shortStart, shortEnd) => {
    const { role } = await assertEmployeeAccess('manageRules');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey || '')) throw new Error('BAD_REQUEST: תאריך לא תקין.');
    const cleanMode = HOLIDAY_MODES.includes(mode) ? mode : '';
    const cleanStart = /^\d{2}:\d{2}$/.test(shortStart || '') ? shortStart : '';
    const cleanEnd = /^\d{2}:\d{2}$/.test(shortEnd || '') ? shortEnd : '';

    const result = await wixData.query('AvailabilitySettings')
        .eq('settingKey', 'default').limit(1).find(SA);
    const row = result.items?.[0];
    if (!row) throw new Error('NOT_FOUND: שורת AvailabilitySettings לא נמצאה.');

    let list = [];
    try { const parsed = JSON.parse(row.holidays || '[]'); if (Array.isArray(parsed)) list = parsed; } catch (_) { list = []; }
    const idx = list.findIndex(h => h?.date === dateKey);
    if (idx >= 0) {
        list[idx] = { ...list[idx], mode: cleanMode, shortStart: cleanStart, shortEnd: cleanEnd };
    } else {
        // Manager can also set a mode on a plain (non-holiday) date, e.g. an
        // ad-hoc closure day, without it being a Hebcal-imported holiday.
        list.push({ date: dateKey, name: '', hebcalId: '', mode: cleanMode, shortStart: cleanStart, shortEnd: cleanEnd });
    }

    await wixData.update('AvailabilitySettings', { ...row, holidays: JSON.stringify(list) }, SA);
    await publishSchedulingUpdate('holidays-updated', { dateKey });
    // console.log(`[staffAdminService] setHolidayMode: ${dateKey} -> ${cleanMode || 'regular'} by ${role._id}`);
    return { ok: true };
});

/** Manual "sync now" button in admin — fetches Hebcal for a given year (default: current). */
export const syncHolidaysNow = webMethod(Permissions.SiteMember, async (year) => {
    const { role } = await assertEmployeeAccess('manageRules');
    const result = await syncHebcalHolidays(year);
    // console.log(`[staffAdminService] syncHolidaysNow: year=${result.year} by ${role._id}`);
    return result;
});

/** Sets (or clears, when message is empty) a manager note on a calendar day. No new CMS — stored as a JSON map on AvailabilitySettings.dayNotes. */
export const setDayNote = webMethod(Permissions.SiteMember, async (dateKey, message) => {
    const { role } = await assertEmployeeAccess('manageScheduling');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey || '')) throw new Error('BAD_REQUEST: תאריך לא תקין.');
    const cleanMessage = typeof message === 'string' ? message.trim().slice(0, 500) : '';

    const result = await wixData.query('AvailabilitySettings')
        .eq('settingKey', 'default').limit(1).find(SA);
    const row = result.items?.[0];
    if (!row) throw new Error('NOT_FOUND: שורת AvailabilitySettings לא נמצאה.');

    let notes = {};
    try { const parsed = JSON.parse(row.dayNotes || '{}'); if (parsed && typeof parsed === 'object') notes = parsed; } catch (_) { notes = {}; }

    if (cleanMessage) {
        notes[dateKey] = { message: cleanMessage, updatedBy: role.displayName || '', updatedAt: new Date().toISOString() };
    } else {
        delete notes[dateKey];
    }

    await wixData.update('AvailabilitySettings', { ...row, dayNotes: JSON.stringify(notes) }, SA);
    await publishSchedulingUpdate('day-note-updated', { dateKey });
    // console.log(`[staffAdminService] setDayNote: ${dateKey} ${cleanMessage ? 'set' : 'cleared'} by ${role._id}`);
    return { ok: true };
});

/**
 * Defines (or updates) a "sketch sewing" duty window on a calendar day —
 * visible only to employees holding the sketchSewingSkill flag. No new CMS —
 * stored as a JSON map on AvailabilitySettings.sketchSewingDays.
 *
 * If a tufting workshop appears on the board for that date and the caller
 * hasn't confirmed the overlap yet, returns { ok: false, needsConfirm: true }
 * without writing anything — the admin UI must re-call with confirmOverlap=true.
 */
export const saveSketchSewingDay = webMethod(Permissions.SiteMember, async (dateKey, startTime, endTime, confirmOverlap) => {
    const { role } = await assertEmployeeAccess('manageRules');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey || '')) throw new Error('BAD_REQUEST: תאריך לא תקין.');
    if (!/^\d{2}:\d{2}$/.test(startTime || '') || !/^\d{2}:\d{2}$/.test(endTime || '')) {
        throw new Error('BAD_REQUEST: שעת התחלה/סיום לא תקינה.');
    }
    if (startTime >= endTime) throw new Error('BAD_REQUEST: שעת ההתחלה חייבת להיות לפני שעת הסיום.');

    const hasTufting = await dateHasTuftingWorkshop(dateKey);
    if (hasTufting && !confirmOverlap) {
        return { ok: false, needsConfirm: true };
    }

    const result = await wixData.query('AvailabilitySettings')
        .eq('settingKey', 'default').limit(1).find(SA);
    const row = result.items?.[0];
    if (!row) throw new Error('NOT_FOUND: שורת AvailabilitySettings לא נמצאה.');

    let days = {};
    try { const parsed = JSON.parse(row.sketchSewingDays || '{}'); if (parsed && typeof parsed === 'object') days = parsed; } catch (_) { days = {}; }

    days[dateKey] = {
        startTime,
        endTime,
        confirmedOverlap: !!hasTufting,
        updatedBy: role.displayName || '',
        updatedAt: new Date().toISOString(),
    };

    await wixData.update('AvailabilitySettings', { ...row, sketchSewingDays: JSON.stringify(days) }, SA);
    await publishSchedulingUpdate('sketch-duty-updated', { dateKey });
    // console.log(`[staffAdminService] saveSketchSewingDay: ${dateKey} ${startTime}-${endTime} by ${role._id}`);
    return { ok: true };
});

/** Removes a "sketch sewing" duty day. */
export const deleteSketchSewingDay = webMethod(Permissions.SiteMember, async (dateKey) => {
    const { role } = await assertEmployeeAccess('manageRules');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey || '')) throw new Error('BAD_REQUEST: תאריך לא תקין.');

    const result = await wixData.query('AvailabilitySettings')
        .eq('settingKey', 'default').limit(1).find(SA);
    const row = result.items?.[0];
    if (!row) throw new Error('NOT_FOUND: שורת AvailabilitySettings לא נמצאה.');

    let days = {};
    try { const parsed = JSON.parse(row.sketchSewingDays || '{}'); if (parsed && typeof parsed === 'object') days = parsed; } catch (_) { days = {}; }
    delete days[dateKey];

    await wixData.update('AvailabilitySettings', { ...row, sketchSewingDays: JSON.stringify(days) }, SA);
    await publishSchedulingUpdate('sketch-duty-updated', { dateKey });
    // console.log(`[staffAdminService] deleteSketchSewingDay: ${dateKey} by ${role._id}`);
    return { ok: true };
});

export const updateAvailabilitySettings = webMethod(Permissions.SiteMember, async (patch) => {
    const { role } = await assertEmployeeAccess('manageRules');
    if (!patch || typeof patch !== 'object') throw new Error('BAD_REQUEST: חסרות הגדרות.');

    const result = await wixData.query('AvailabilitySettings')
        .eq('settingKey', 'default').limit(1).find(SA);
    const row = result.items?.[0];
    if (!row) throw new Error('NOT_FOUND: שורת AvailabilitySettings לא נמצאה.');

    const updated = { ...row };
    const positiveNumberFields = [
        'deadlineDaysBeforeMonthEnd',
        'monthsAheadAllowed',
        'defaultMinShiftsPerWeek',
        'defaultMinShiftHours',
    ];
    for (const field of positiveNumberFields) {
        if (patch[field] === undefined) continue;
        const value = Number(patch[field]);
        if (!Number.isFinite(value) || value <= 0) throw new Error('BAD_REQUEST: ערך מספרי לא תקין.');
        updated[field] = value;
    }
    const nonNegativeNumberFields = ['requiredFridaysPerMonth', 'requiredSaturdaysPerMonth', 'defaultRequiredAfternoonEveningPerWeek'];
    for (const field of nonNegativeNumberFields) {
        if (patch[field] === undefined) continue;
        const value = Number(patch[field]);
        if (!Number.isFinite(value) || value < 0) throw new Error('BAD_REQUEST: ערך מספרי לא תקין.');
        updated[field] = value;
    }
    for (const field of ['defaultShiftStart', 'defaultShiftEnd']) {
        if (patch[field] === undefined) continue;
        const value = String(patch[field] || '');
        if (!/^\d{2}:\d{2}$/.test(value)) throw new Error('BAD_REQUEST: שעה לא תקינה.');
        updated[field] = value;
    }
    if (patch.bonusUnlockEnabled !== undefined) updated.bonusUnlockEnabled = !!patch.bonusUnlockEnabled;
    if (patch.autoApproveShifts !== undefined) updated.autoApproveShifts = !!patch.autoApproveShifts;

    await wixData.update('AvailabilitySettings', updated, SA);
    await publishSchedulingUpdate('settings-updated', {});
    // console.log(`[staffAdminService] updateAvailabilitySettings by ${role._id}`);
    return { ok: true };
});

// ---------------------------------------------------------------------------
// Employee vacations (Friday/Saturday requirement exemptions)
// ---------------------------------------------------------------------------

export const listVacations = webMethod(Permissions.SiteMember, async () => {
    await assertEmployeeAccess('manageEmployees');
    const [vacations, rolesResult] = await Promise.all([
        listAllVacations(),
        wixData.query('Dashboard_Roles').limit(1000).find(SA).catch(() => ({ items: [] })),
    ]);
    const nameById = {};
    for (const r of (rolesResult.items || [])) nameById[r._id] = r.displayName || '(ללא שם)';
    return vacations.map(v => ({ ...v, employeeName: nameById[v.employeeId] || '—' }));
});

export const saveEmployeeVacation = webMethod(Permissions.SiteMember, async (vacation) => {
    const { role } = await assertEmployeeAccess('manageEmployees');
    const saved = await saveVacationRow(vacation);
    await publishSchedulingUpdate('vacation-updated', { employeeId: saved.employeeId });
    // console.log(`[staffAdminService] saveEmployeeVacation: ${saved.id} by ${role._id}`);
    return { ok: true, vacation: saved };
});

export const deleteEmployeeVacation = webMethod(Permissions.SiteMember, async (vacationId) => {
    const { role } = await assertEmployeeAccess('manageEmployees');
    await deleteVacationRow(vacationId);
    await publishSchedulingUpdate('vacation-updated', {});
    // console.log(`[staffAdminService] deleteEmployeeVacation: ${vacationId} by ${role._id}`);
    return { ok: true };
});

export const approveEmployeeVacation = webMethod(Permissions.SiteMember, async (vacationId, managerComment) => {
    const { role } = await assertEmployeeAccess('manageEmployees');
    const result = await decideVacationRequest(vacationId, true, managerComment);
    await notifyVacationDecision(result.vacation, true).catch(err => console.error('[staffAdminService] vacation notify:', err?.message || err));
    await publishSchedulingUpdate('vacation-updated', { employeeId: result.vacation?.employeeId });
    // console.log(`[staffAdminService] approveEmployeeVacation: ${vacationId} by ${role._id}`);
    return result;
});

export const rejectEmployeeVacation = webMethod(Permissions.SiteMember, async (vacationId, managerComment) => {
    const { role } = await assertEmployeeAccess('manageEmployees');
    const result = await decideVacationRequest(vacationId, false, managerComment);
    await notifyVacationDecision(result.vacation, false).catch(err => console.error('[staffAdminService] vacation notify:', err?.message || err));
    await publishSchedulingUpdate('vacation-updated', { employeeId: result.vacation?.employeeId });
    // console.log(`[staffAdminService] rejectEmployeeVacation: ${vacationId} by ${role._id}`);
    return result;
});

export const decideAvailabilityRequest = webMethod(Permissions.SiteMember, async (requestId, approve, managerComment) => {
    await assertEmployeeAccess('manageEmployees');
    return decideRequest(requestId, !!approve, managerComment);
});

// ---------------------------------------------------------------------------
// WhatsApp templates
// ---------------------------------------------------------------------------

export const getStaffTemplates = webMethod(Permissions.SiteMember, async () => {
    await assertEmployeeAccess('manageTemplates');
    const result = await wixData.query('WhatsApp_Templates').ascending('title').limit(1000).find(SA);
    return (result.items || []).map(t => mapTemplateRow(t, EMPLOYEE_ACTION_KEYS));
});

export const saveStaffTemplate = webMethod(Permissions.SiteMember, async (template) => {
    await assertEmployeeAccess('manageTemplates');
    const title = String(template?.title || '').trim().slice(0, 120);
    const body = String(template?.body || '').trim();
    if (!title || !body) throw new Error('BAD_REQUEST: יש להזין כותרת ותוכן.');

    const use = assertTemplateUse(template?.use, TEMPLATE_USE.EMPLOYEES);
    const data = { title, messageBody: body, use };
    let saved;
    if (template?.id) {
        const existing = await wixData.get('WhatsApp_Templates', template.id, SA).catch(() => null);
        if (!existing) throw new Error('NOT_FOUND: התבנית לא נמצאה.');
        // actionKey is permanent once set — never let a client-side save clear it.
        saved = await wixData.update('WhatsApp_Templates', { ...existing, ...data, actionKey: existing.actionKey || null }, SA);
    } else {
        saved = await wixData.insert('WhatsApp_Templates', { ...data, isSystem: false }, SA);
    }
    return mapTemplateRow(saved, EMPLOYEE_ACTION_KEYS);
});

export const deleteStaffTemplate = webMethod(Permissions.SiteMember, async (templateId) => {
    await assertEmployeeAccess('manageTemplates');
    const existing = await wixData.get('WhatsApp_Templates', templateId, SA).catch(() => null);
    if (!existing) throw new Error('NOT_FOUND: התבנית לא נמצאה.');
    if (existing.isSystem) throw new Error('BAD_REQUEST: לא ניתן למחוק תבנית מערכת.');
    await wixData.remove('WhatsApp_Templates', templateId, SA);
    return { ok: true };
});

// ---------------------------------------------------------------------------
// WhatsApp nudge
// ---------------------------------------------------------------------------

export const sendAvailabilityNudge = webMethod(Permissions.SiteMember, async (roleIds, monthKey) => {
    const { role } = await assertEmployeeAccess('manageScheduling');
    const ids = (Array.isArray(roleIds) ? roleIds : [roleIds]).filter(Boolean);
    if (!ids.length) throw new Error('BAD_REQUEST: לא נבחרו עובדים.');

    let sent = 0;
    const failures = [];
    for (const id of ids) {
        const target = await wixData.get('Dashboard_Roles', id, SA).catch(() => null);
        if (!target?.phone) { failures.push({ id, reason: 'אין מספר טלפון' }); continue; }
        try {
            const result = await enqueueNotification({
                actionKey: 'employee_availability_nudge',
                recipientId: target._id,
                recipientPhone: target.phone,
                priority: PRIORITY.NORMAL,
                entityKey: `nudge:${monthKey || 'הקרוב'}:${target._id}`,
                digest: { line: `תזכורת להגיש זמינות לחודש ${monthKey || 'הקרוב'}` },
                vars: {
                    displayName: target.displayName || '',
                    monthKey: monthKey || 'הקרוב',
                    portalLink: PORTAL_URL,
                },
            });
            if (result.queued) sent++;
            else failures.push({ id, reason: result.reason === 'duplicate' ? 'כבר נשלחה תזכורת לאחרונה' : 'שגיאת שליחה' });
        } catch (err) {
            failures.push({ id, reason: err?.message || 'שגיאת שליחה' });
        }
    }
    // Informational reminder — no longer force-flushed; rides the aggregation
    // window and gets swept by the next hourly job (merges with anything
    // else queued for the same employee in that window).
    // console.log(`[staffAdminService] sendAvailabilityNudge: queued=${sent} failures=${failures.length} by ${role._id}`);
    return { ok: true, sent, failures };
});

// ---------------------------------------------------------------------------
// Manual assignment control
// ---------------------------------------------------------------------------

/**
 * Manager assigns an employee to a day — zero, one, or several workshops at
 * once (each becomes its own ShiftAssignments row on the shared submission),
 * plus a single work-type ("מתלה": סדנה/פתיחה/קיפול) for that day. An empty
 * workshopTypeIds array is valid — used for days with no workshops, where the
 * manager still wants to schedule the employee (e.g. for opening/closing).
 */
/**
 * Core assignment logic shared by `manualAssign` and `swapAssignment`.
 * Does not run the scheduling engine or flush the outbox — callers own
 * that so a swap (cancel + assign) only triggers it once, at the end.
 */
async function _manualAssignCore(role, dateKey, workshopTypeIds, employeeId, workType, opts = {}) {
    const notify = opts.notify !== false;
    let taskType = normalizeTaskType(opts.taskType);
    let shiftNote = String(opts.shiftNote || '').trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey || '') || !employeeId) {
        throw new Error('BAD_REQUEST: חסרים פרטים לשיבוץ.');
    }
    const typeIds = Array.from(new Set(
        (Array.isArray(workshopTypeIds) ? workshopTypeIds : (workshopTypeIds ? [workshopTypeIds] : []))
            .filter(Boolean)
    ));

    const target = await wixData.get('Dashboard_Roles', employeeId, SA).catch(() => null);
    if (!target) throw new Error('NOT_FOUND: העובד/ת לא נמצא/ה.');

    const approvedVacations = await loadVacationsForEmployee(employeeId);
    const onVacation = approvedVacations.some(v => v.startDate <= dateKey && dateKey <= v.endDate);
    if (onVacation) {
        throw new Error(`CONFLICT: לא ניתן לשבץ את ${target.displayName || 'העובד/ת'} בתאריך זה — יש לו/ה חופשה מאושרת ביום זה.`);
    }

    // A session only scopes single-workshop assigns (the calendar's per-session picker).
    const sessionStart = typeIds.length === 1 ? canonicalSessionKey(opts.sessionStart) : null;
    const board = await buildBoard(dateKey, dateKey, { consistent: true });
    const alreadyAssigned = typeIds.filter(id => isAssignedToSession(board.days[dateKey]?.types?.[id], employeeId, sessionStart));
    const toAssign = typeIds.filter(id => !alreadyAssigned.includes(id));
    if (typeIds.length && !toAssign.length) {
        throw new Error(sessionStart
            ? 'CONFLICT: העובד/ת כבר משובץ/ת למפגש זה.'
            : 'CONFLICT: העובד/ת כבר משובץ/ת לכל הסדנאות שנבחרו ביום זה.');
    }

    const settings = await loadSettings();
    const normalizedWorkType = normalizeWorkType(workType);
    const existing = await wixData.query('AvailabilitySubmissions')
        .eq('employeeId', employeeId)
        .between('date', new Date(`${dateKey}T00:00:00Z`), new Date(`${dateKey}T23:59:59Z`))
        .limit(20).find(SA).catch(() => ({ items: [] }));

    // Several slots per day: prefer the slot the manager picked, then an already-scheduled one.
    const dayRows = existing.items || [];
    let submission = (opts.submissionId && dayRows.find(r => r._id === opts.submissionId))
        || dayRows.find(r => r.status === SUBMISSION_STATUS.SCHEDULED)
        || dayRows[0] || null;
    // The submission is shared by every shift that day — callers that don't send these keep the current values.
    if (submission && opts.taskType === undefined) taskType = normalizeTaskType(submission.taskType);
    if (submission && opts.shiftNote === undefined) shiftNote = String(submission.shiftNote || '').trim();
    const needsUpdate = submission && (
        submission.status !== SUBMISSION_STATUS.SCHEDULED ||
        submission.studioOnly ||
        normalizeWorkType(submission.workType) !== normalizedWorkType ||
        normalizeTaskType(submission.taskType) !== taskType ||
        (submission.shiftNote || '') !== shiftNote
    );
    if (submission) {
        if (needsUpdate) {
            submission = await wixData.update('AvailabilitySubmissions', {
                ...submission,
                status: SUBMISSION_STATUS.SCHEDULED,
                managerOverride: true,
                studioOnly: false,
                workType: normalizedWorkType,
                taskType,
                shiftNote,
            }, SA);
        }
    } else {
        submission = await wixData.insert('AvailabilitySubmissions', {
            employeeId,
            staffId: refId(target.connectedStaff),
            date: new Date(`${dateKey}T12:00:00Z`),
            startTime: settings.defaultShiftStart,
            endTime: settings.defaultShiftEnd,
            status: SUBMISSION_STATUS.SCHEDULED,
            monthKey: dateKey.slice(0, 7),
            managerOverride: true,
            workType: normalizedWorkType,
            taskType,
            shiftNote,
            submittedByName: role.displayName || 'מנהל/ת',
            notes: 'שיבוץ ידני על ידי מנהל/ת',
        }, SA);
    }

    const { typesById } = await loadWorkshopTypeMap();
    for (const workshopTypeId of toAssign) {
        await wixData.insert('ShiftAssignments', {
            dateKey,
            date: new Date(`${dateKey}T12:00:00Z`),
            monthKey: dateKey.slice(0, 7),
            workshopTypeId,
            workshopName: typesById[workshopTypeId]?.name || 'סדנה',
            employeeId,
            submissionId: submission._id,
            status: ASSIGNMENT_STATUS.APPROVED,
            source: 'MANUAL',
            workType: normalizedWorkType,
            taskType,
            shiftNote,
            sessionStart,
        }, SA);
    }

    await publishSchedulingUpdate('manual-assign', { dateKey });

    // Schedule-change notification (Module D) — queued only; caller flushes.
    if (notify && target.phone) {
        const [y, m, d] = dateKey.split('-').map(Number);
        const dow = new Intl.DateTimeFormat('he-IL', { weekday: 'long' }).format(new Date(Date.UTC(y, m - 1, d)));
        const names = toAssign.map(id => typesById[id]?.name || 'סדנה');
        const detail = names.length ? `בסדנת ${names.join(', ')} ` : '';
        await enqueueNotification({
            actionKey: 'employee_shift_assigned',
            recipientId: target._id,
            recipientPhone: target.phone,
            priority: PRIORITY.NORMAL,
            entityKey: `shift:${dateKey}:${target._id}`,
            digest: { line: `${dow}, ${d}.${m}.${y} — ${names.join(', ') || 'סדנה'}`, kind: 'assigned' },
            vars: { displayName: target.displayName || '', detail, dow, date: `${d}.${m}.${y}`, portalLink: PORTAL_URL },
        });
    }

    // console.log(`[staffAdminService] manualAssign: ${employeeId} → ${dateKey}/[${toAssign.join(',')}] workType=${normalizedWorkType} by ${role._id}`);
    return { ok: true, assigned: toAssign.length, skipped: alreadyAssigned.length, target };
}

/**
 * Manager assigns an employee to a day — zero, one, or several workshops at
 * once (each becomes its own ShiftAssignments row on the shared submission),
 * plus a single work-type ("מתלה": סדנה/פתיחה/קיפול) for that day. An empty
 * workshopTypeIds array is valid — used for days with no workshops, where the
 * manager still wants to schedule the employee (e.g. for opening/closing).
 *
 * `opts`: { notify = true, taskType = null, shiftNote = '' } — taskType/shiftNote
 * are only meaningful for morning shifts, validated against TASK_TYPES.
 */
export const manualAssign = webMethod(Permissions.SiteMember, async (dateKey, workshopTypeIds, employeeId, workType, opts = {}) => {
    const { role } = await assertEmployeeAccess('manageScheduling');
    const result = await _manualAssignCore(role, dateKey, workshopTypeIds, employeeId, workType, opts);
    await closeResolvedOffersForDate(dateKey);
    if (opts?.notify !== false && !opts?.deferFlush) {
        await flushOutbox({ force: true }).catch(err => console.error('[staffAdminService] flushOutbox failed:', err?.message || err));
    }
    return result;
});

/**
 * Core cancel/restore logic shared by `cancelAssignment` and `swapAssignment`.
 * Does not run the scheduling engine or flush the outbox — see note above.
 */
async function _cancelAssignmentCore(role, dateKey, workshopTypeId, employeeId, disposition = 'restore', opts = {}) {
    const notify = opts.notify !== false;
    const mode = disposition === 'delete' ? 'delete' : 'restore';
    const result = await wixData.query('ShiftAssignments')
        .eq('dateKey', dateKey)
        .eq('workshopTypeId', workshopTypeId)
        .eq('employeeId', employeeId)
        .ne('status', ASSIGNMENT_STATUS.CANCELLED)
        .limit(10).find(SA).catch(() => ({ items: [] }));
    const sessionStart = canonicalSessionKey(opts.sessionStart);
    const rows = (result.items || []).filter(a => {
        const rowKey = canonicalSessionKey(a.sessionStart);
        return !sessionStart || !rowKey || rowKey === sessionStart;
    });
    if (!rows.length) throw new Error('NOT_FOUND: השיבוץ לא נמצא.');

    // An all-sessions row losing one session is split so the employee keeps the others.
    let otherSessions = [];
    if (sessionStart && rows.some(a => !canonicalSessionKey(a.sessionStart))) {
        const board = await buildBoard(dateKey, dateKey, { consistent: true });
        const ownSessions = new Set(result.items.map(a => canonicalSessionKey(a.sessionStart)).filter(Boolean));
        otherSessions = (board.days[dateKey]?.types?.[workshopTypeId]?.sessions || [])
            .filter(s => s !== sessionStart && !ownSessions.has(s));
    }

    const submissionIds = new Set();
    for (const a of rows) {
        await wixData.update('ShiftAssignments', { ...a, status: ASSIGNMENT_STATUS.CANCELLED }, SA);
        if (a.submissionId) submissionIds.add(a.submissionId);
        if (!sessionStart || canonicalSessionKey(a.sessionStart)) continue;
        const { _id, _createdDate, _updatedDate, _owner, confirmToken, confirmStage, confirmSentAt, ...base } = a;
        for (const s of otherSessions) {
            await wixData.insert('ShiftAssignments', {
                ...base,
                sessionStart: s,
                confirmationState: a.confirmationState === 'CONFIRMED' ? 'CONFIRMED' : 'NONE',
            }, SA);
        }
    }

    for (const subId of submissionIds) {
        const sub = await wixData.get('AvailabilitySubmissions', subId, SA).catch(() => null);
        if (!sub) continue;
        const stillAssigned = await wixData.query('ShiftAssignments')
            .eq('submissionId', subId)
            .ne('status', ASSIGNMENT_STATUS.CANCELLED)
            .limit(1)
            .find(SA)
            .catch(() => ({ items: [] }));
        if (stillAssigned.items?.length) continue;
        if (await hasStudioJobs(employeeId, dateKey)) continue; // studio job keeps the day shift

        if (mode === 'delete') {
            await wixData.remove('AvailabilitySubmissions', subId, SA);
        } else if (sub.status === SUBMISSION_STATUS.SCHEDULED || sub.status === SUBMISSION_STATUS.STANDBY || sub.autoApproved) {
            await wixData.update('AvailabilitySubmissions', {
                ...sub,
                status: SUBMISSION_STATUS.SUBMITTED,
                autoApproved: false,
            }, SA);
        }
    }

    // Schedule-change notification (Module D) — queued only; caller flushes.
    const target = await wixData.get('Dashboard_Roles', employeeId, SA).catch(() => null);
    if (notify && target?.phone && !(await hasStudioJobs(employeeId, dateKey))) {
        const [y, m, d] = dateKey.split('-').map(Number);
        const dow = new Intl.DateTimeFormat('he-IL', { weekday: 'long' }).format(new Date(Date.UTC(y, m - 1, d)));
        await enqueueNotification({
            actionKey: 'employee_shift_cancelled',
            recipientId: target._id,
            recipientPhone: target.phone,
            priority: PRIORITY.NORMAL,
            entityKey: `shift:${dateKey}:${target._id}`,
            digest: { line: `${dow}, ${d}.${m}.${y}`, kind: 'cancelled' },
            vars: { displayName: target.displayName || '', dow, date: `${d}.${m}.${y}`, portalLink: PORTAL_URL },
        });
    }

    // console.log(`[staffAdminService] cancelAssignment: ${employeeId} @ ${dateKey}/${workshopTypeId} disposition=${mode} by ${role._id}`);
    return { ok: true, disposition: mode, target };
}

/**
 * `opts`: { notify = true } — controls whether a WhatsApp update is queued
 * for the removed employee (manager checkbox, checked by default).
 */
export const cancelAssignment = webMethod(Permissions.SiteMember, async (dateKey, workshopTypeId, employeeId, disposition = 'restore', opts = {}) => {
    const { role } = await assertEmployeeAccess('manageScheduling');
    const result = await _cancelAssignmentCore(role, dateKey, workshopTypeId, employeeId, disposition, opts);
    // Freed capacity: rerun the engine for that day (auto-fill / offers / open call);
    // its own flushOutbox handles both this cancellation and any resulting refill notice.
    await runScheduling(dateKey, dateKey);
    await flushOutbox({ force: true }).catch(err => console.error('[staffAdminService] flushOutbox failed:', err?.message || err));
    await publishSchedulingUpdate('cancel-assignment', { dateKey, employeeId, disposition: result.disposition });
    return { ok: true, disposition: result.disposition };
});

/**
 * Manager replaces one employee with another for a specific workshop/slot on
 * a day, in one atomic operation (cancel outgoing + assign incoming, single
 * scheduling-engine run + outbox flush). Validates the replacement before
 * mutating anything:
 *  - approved vacation that day → blocked
 *  - already assigned to this exact workshopTypeId that day (status משובץ) →
 *    blocked until their status is changed back to הוגש
 *  - already משובץ elsewhere that day → allowed, returned as a non-blocking
 *    `warning` for the manager UI to surface
 *
 * `opts`: { notifyFrom = true, notifyTo = true, fromDisposition = 'restore',
 *           workType, taskType, shiftNote }
 */
/**
 * Core swap logic shared by `swapAssignment` and `applyScheduleBatch`.
 * Does not run the scheduling engine, flush the outbox, or publish — callers do that once.
 */
async function _swapAssignmentCore(role, dateKey, workshopTypeId, fromEmployeeId, toEmployeeId, opts = {}) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey || '') || !workshopTypeId || !fromEmployeeId || !toEmployeeId) {
        throw new Error('BAD_REQUEST: חסרים פרטים להחלפה.');
    }
    if (fromEmployeeId === toEmployeeId) {
        throw new Error('BAD_REQUEST: יש לבחור עובד/ת אחר/ת להחלפה.');
    }

    const toTarget = await wixData.get('Dashboard_Roles', toEmployeeId, SA).catch(() => null);
    if (!toTarget) throw new Error('NOT_FOUND: העובד/ת המחליף/ה לא נמצא/ה.');

    const approvedVacations = await loadVacationsForEmployee(toEmployeeId);
    const onVacation = approvedVacations.some(v => v.startDate <= dateKey && dateKey <= v.endDate);
    if (onVacation) {
        return { ok: false, blocked: true, reason: `לא ניתן לשבץ את ${toTarget.displayName || 'העובד/ת'} בתאריך זה — יש לו/ה חופשה מאושרת ביום זה.` };
    }

    const sessionStart = canonicalSessionKey(opts.sessionStart);
    const board = await buildBoard(dateKey, dateKey, { consistent: true });
    const type = board.days[dateKey]?.types?.[workshopTypeId];

    // Exact same slot/workshop: block until the candidate's status is changed off משובץ.
    if (isAssignedToSession(type, toEmployeeId, sessionStart)) {
        return {
            ok: false,
            blocked: true,
            reason: `${toTarget.displayName || 'העובד/ת'} כבר משובץ/ת לאותה סדנה/משמרת ביום זה — יש לשנות את הסטטוס שלו/ה ל"הוגש" לפני ההחלפה.`,
        };
    }

    // Working a different slot that day with משובץ status: allow, but flag for the manager.
    let warning = null;
    const toSubResult = await wixData.query('AvailabilitySubmissions')
        .eq('employeeId', toEmployeeId)
        .between('date', new Date(`${dateKey}T00:00:00Z`), new Date(`${dateKey}T23:59:59Z`))
        .limit(1).find(SA).catch(() => ({ items: [] }));
    const existingToSub = toSubResult.items?.[0] || null;
    if (existingToSub?.status === SUBMISSION_STATUS.SCHEDULED) {
        warning = `${toTarget.displayName || 'העובד/ת'} משובץ/ת גם למשמרת/סדנה אחרת ביום זה.`;
    }

    const workType = normalizeWorkType(opts.workType
        ?? (existingToSub?.status === SUBMISSION_STATUS.SCHEDULED ? existingToSub.workType : undefined));
    const cancelResult = await _cancelAssignmentCore(role, dateKey, workshopTypeId, fromEmployeeId, opts.fromDisposition || 'restore', {
        notify: opts.notifyFrom !== false,
        sessionStart,
    });
    const assignResult = await _manualAssignCore(role, dateKey, [workshopTypeId], toEmployeeId, workType, {
        notify: opts.notifyTo !== false,
        taskType: opts.taskType,
        shiftNote: opts.shiftNote,
        sessionStart,
        submissionId: opts.submissionId,
    });

    // console.log(`[staffAdminService] swapAssignment: ${fromEmployeeId} → ${toEmployeeId} @ ${dateKey}/${workshopTypeId} by ${role._id}`);
    return { ok: true, warning, disposition: cancelResult.disposition, assigned: assignResult.assigned };
}

export const swapAssignment = webMethod(Permissions.SiteMember, async (dateKey, workshopTypeId, fromEmployeeId, toEmployeeId, opts = {}) => {
    const { role } = await assertEmployeeAccess('manageScheduling');
    const result = await _swapAssignmentCore(role, dateKey, workshopTypeId, fromEmployeeId, toEmployeeId, opts);
    if (!result.ok) return result;

    await runScheduling(dateKey, dateKey);
    await flushOutbox({ force: true }).catch(err => console.error('[staffAdminService] flushOutbox failed:', err?.message || err));
    await publishSchedulingUpdate('swap-assignment', { dateKey, workshopTypeId, fromEmployeeId, toEmployeeId });
    return result;
});

const BATCH_ACTION_CAP = 50;
const BATCH_ACTION_TYPES = new Set(['adminManualAssign', 'adminCancelAssignment', 'adminSwapAssignment']);

/**
 * Fast, side-effect-free shape check for one queued batch action — mirrors the required
 * fields each core function validates internally, but runs before any DB write so a
 * malformed row fails immediately with a clear reason instead of a generic core-thrown error.
 */
function validateBatchAction(type, payload) {
    const p = payload || {};
    if (!BATCH_ACTION_TYPES.has(type)) return `סוג פעולה לא ידוע: ${type}`;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(p.dateKey || '')) return 'תאריך חסר או לא תקין בפעולה.';
    if (type === 'adminManualAssign') {
        if (!p.employeeId) return 'חסר מזהה עובד/ת לשיבוץ.';
    }
    if (type === 'adminCancelAssignment') {
        if (!p.employeeId) return 'חסר מזהה עובד/ת להסרה.';
    }
    if (type === 'adminSwapAssignment') {
        if (!p.workshopTypeId || !p.fromEmployeeId || !p.toEmployeeId) return 'חסרים פרטים להחלפה (סדנה/עובד/ת).';
        if (p.fromEmployeeId === p.toEmployeeId) return 'יש לבחור עובד/ת אחר/ת להחלפה.';
    }
    return null;
}

/**
 * Identifies "the same action" for server-side de-duplication — mirrors the frontend queue's
 * own dedupe key, as a defense-in-depth guard against a stale/duplicated client queue applying
 * the same effective change twice within one batch.
 */
function batchActionDedupeKey(type, payload) {
    const p = payload || {};
    if (type === 'adminManualAssign') {
        const ids = (Array.isArray(p.workshopTypeIds) ? p.workshopTypeIds : []).slice().sort().join(',');
        return `assign:${p.dateKey}:${p.employeeId}:${ids}:${p.sessionStart || ''}`;
    }
    if (type === 'adminCancelAssignment') {
        return `cancel:${p.dateKey}:${p.workshopTypeId || ''}:${p.sessionStart || ''}:${p.employeeId}:${p.disposition || 'restore'}`;
    }
    if (type === 'adminSwapAssignment') {
        return `swap:${p.dateKey}:${p.workshopTypeId}:${p.sessionStart || ''}:${p.fromEmployeeId}:${p.toEmployeeId}`;
    }
    return `${type}:${JSON.stringify(p)}`;
}

/**
 * Applies a queued batch of scheduling actions (assign / cancel / swap) built by the
 * manager's local "batch mode" queue (the board's draft-save workflow), in order, as one
 * atomic-ish operation: each action runs through its core helper (so per-action
 * validation/notifications still apply), then the scheduling engine, outbox flush, and
 * update publish happen exactly once for the whole batch. `opts.notify` overrides every
 * per-action notify flag (the queue's global toggle).
 *
 * One action failing does not abort the rest — failures are collected and returned so the
 * frontend can prune succeeded items and keep failed ones queued for retry. Wix Data has no
 * real multi-record transaction, so this is explicitly best-effort/partial-success semantics,
 * never all-or-nothing.
 */
export const applyScheduleBatch = webMethod(Permissions.SiteMember, async (actions, opts = {}) => {
    const { role } = await assertEmployeeAccess('manageScheduling');
    const list = Array.isArray(actions) ? actions.slice(0, BATCH_ACTION_CAP) : [];
    const notify = opts.notify !== false;
    const results = [];
    const affectedDates = new Set();
    const seenKeys = new Set();

    for (let i = 0; i < list.length; i++) {
        const action = list[i] || {};
        const { type, payload = {} } = action;

        const validationError = validateBatchAction(type, payload);
        if (validationError) {
            results.push({ index: i, ok: false, reason: validationError });
            continue;
        }

        const dedupeKey = batchActionDedupeKey(type, payload);
        if (seenKeys.has(dedupeKey)) {
            results.push({ index: i, ok: false, reason: 'פעולה כפולה בתוך אותה אצווה — דולגה.' });
            continue;
        }
        seenKeys.add(dedupeKey);

        try {
            if (type === 'adminManualAssign') {
                const r = await _manualAssignCore(role, payload.dateKey, payload.workshopTypeIds, payload.employeeId, payload.workType, {
                    notify,
                    taskType: payload.taskType,
                    shiftNote: payload.shiftNote,
                    sessionStart: payload.sessionStart,
                });
                affectedDates.add(payload.dateKey);
                results.push({ index: i, ok: true, ...r });
            } else if (type === 'adminCancelAssignment') {
                const r = await _cancelAssignmentCore(role, payload.dateKey, payload.workshopTypeId, payload.employeeId, payload.disposition, {
                    notify,
                    sessionStart: payload.sessionStart,
                });
                affectedDates.add(payload.dateKey);
                results.push({ index: i, ok: true, ...r });
            } else if (type === 'adminSwapAssignment') {
                const r = await _swapAssignmentCore(role, payload.dateKey, payload.workshopTypeId, payload.fromEmployeeId, payload.toEmployeeId, {
                    notifyFrom: notify,
                    notifyTo: notify,
                    sessionStart: payload.sessionStart,
                });
                affectedDates.add(payload.dateKey);
                if (!r.ok) {
                    results.push({ index: i, ok: false, blocked: true, reason: r.reason });
                } else {
                    results.push({ index: i, ok: true, warning: r.warning });
                }
            }
        } catch (err) {
            const message = String(err?.message || err || '');
            results.push({ index: i, ok: false, reason: message.replace(/^[A-Z_]+:\s*/, '') || 'הפעולה נכשלה.' });
        }
    }

    if (affectedDates.size) {
        const dates = [...affectedDates].sort();
        await runScheduling(dates[0], dates[dates.length - 1]);
    }
    await flushOutbox({ force: true }).catch(err => console.error('[staffAdminService] flushOutbox failed:', err?.message || err));
    await publishSchedulingUpdate('batch-apply', { count: list.length, dates: [...affectedDates] });

    const savedCount = results.filter(r => r.ok).length;
    // console.log(`[staffAdminService] applyScheduleBatch: ${list.length} actions, ${savedCount} ok by ${role._id}`);
    return { ok: true, results, savedCount, failedCount: results.length - savedCount };
});

async function notifyShiftChange(target, actionKey, vars, dateKey) {
    if (!target?.phone) return;
    const isApproval = actionKey === 'employee_submission_approved';
    const isRejection = actionKey === 'employee_submission_rejected';
    const digest = dateKey && (isApproval || isRejection)
        ? { line: `${vars.dow || ''}, ${vars.date || ''}`, kind: isApproval ? 'assigned' : 'cancelled' }
        : null;
    await enqueueNotification({
        actionKey,
        recipientId: target._id,
        recipientPhone: target.phone,
        priority: PRIORITY.NORMAL,
        entityKey: dateKey ? `shift:${dateKey}:${target._id}` : null,
        digest,
        vars,
    });
    await flushOutbox({ force: true }).catch(err => console.error('[staffAdminService] flushOutbox failed:', err?.message || err));
}

async function cancelAssignmentsForSubmission(submissionId) {
    const result = await wixData.query('ShiftAssignments')
        .eq('submissionId', submissionId)
        .ne('status', ASSIGNMENT_STATUS.CANCELLED)
        .limit(20)
        .find(SA)
        .catch(() => ({ items: [] }));
    for (const a of (result.items || [])) {
        await wixData.update('ShiftAssignments', { ...a, status: ASSIGNMENT_STATUS.CANCELLED }, SA);
    }
}

/** Manager approves a pending submission and optionally sets workshop + work type. */
export const approveSubmission = webMethod(Permissions.SiteMember, async (submissionId, workshopTypeId, workType) => {
    const { role } = await assertEmployeeAccess('manageScheduling');
    if (!submissionId) throw new Error('BAD_REQUEST: חסר מזהה הגשה.');

    const submission = await wixData.get('AvailabilitySubmissions', submissionId, SA).catch(() => null);
    if (!submission) throw new Error('NOT_FOUND: ההגשה לא נמצאה.');
    if (submission.status === SUBMISSION_STATUS.REJECTED) {
        throw new Error('CONFLICT: לא ניתן לאשר הגשה שנדחתה.');
    }

    const dateKey = toDateKey(submission.date);
    const employeeId = submission.employeeId;
    const normalizedWorkType = normalizeWorkType(workType);

    let typeId = workshopTypeId;
    if (!typeId) {
        const board = await buildBoard(dateKey, dateKey, { consistent: true });
        const dayTypeIds = Object.keys(board.days[dateKey]?.types || {});
        if (dayTypeIds.length === 1) typeId = dayTypeIds[0];
        else throw new Error('BAD_REQUEST: יש לבחור סוג סדנה.');
    }

    const board = await buildBoard(dateKey, dateKey, { consistent: true });
    const t = board.days[dateKey]?.types?.[typeId];
    if (t?.assignedEmployeeIds.includes(employeeId)) {
        await wixData.update('AvailabilitySubmissions', {
            ...submission,
            status: SUBMISSION_STATUS.SCHEDULED,
            managerOverride: true,
            workType: normalizedWorkType,
        }, SA);
        const active = await wixData.query('ShiftAssignments')
            .eq('submissionId', submissionId)
            .ne('status', ASSIGNMENT_STATUS.CANCELLED)
            .limit(5)
            .find(SA)
            .catch(() => ({ items: [] }));
        for (const a of (active.items || [])) {
            await wixData.update('ShiftAssignments', { ...a, workType: normalizedWorkType }, SA);
        }
        return { ok: true };
    }

    const conflict = await wixData.query('ShiftAssignments')
        .eq('dateKey', dateKey)
        .eq('employeeId', employeeId)
        .ne('status', ASSIGNMENT_STATUS.CANCELLED)
        .limit(5)
        .find(SA)
        .catch(() => ({ items: [] }));
    if (conflict.items?.length) {
        throw new Error('CONFLICT: העובד/ת כבר משובץ/ת ליום זה.');
    }

    const updated = await wixData.update('AvailabilitySubmissions', {
        ...submission,
        status: SUBMISSION_STATUS.SCHEDULED,
        managerOverride: true,
        workType: normalizedWorkType,
    }, SA);

    const { typesById } = await loadWorkshopTypeMap();
    await wixData.insert('ShiftAssignments', {
        dateKey,
        date: new Date(`${dateKey}T12:00:00Z`),
        monthKey: dateKey.slice(0, 7),
        workshopTypeId: typeId,
        workshopName: typesById[typeId]?.name || 'סדנה',
        employeeId,
        submissionId: updated._id,
        status: ASSIGNMENT_STATUS.APPROVED,
        source: 'MANUAL',
        workType: normalizedWorkType,
    }, SA);

    await closeResolvedOffersForDate(dateKey);
    await publishSchedulingUpdate('approve-submission', { submissionId, dateKey });

    const target = await wixData.get('Dashboard_Roles', employeeId, SA).catch(() => null);
    if (target?.phone) {
        const [y, m, d] = dateKey.split('-').map(Number);
        const dow = new Intl.DateTimeFormat('he-IL', { weekday: 'long' }).format(new Date(Date.UTC(y, m - 1, d)));
        const duty = WORK_TYPE_LABELS[normalizedWorkType] || WORK_TYPE_LABELS[DEFAULT_WORK_TYPE];
        await notifyShiftChange(target, 'employee_submission_approved', {
            displayName: target.displayName || '',
            dow,
            date: `${d}.${m}.${y}`,
            duty,
            portalLink: PORTAL_URL,
        }, dateKey);
    }

    // console.log(`[staffAdminService] approveSubmission: ${submissionId} by ${role._id}`);
    return { ok: true };
});

/** Manager rejects/cancels a submission from the tracker list. */
export const rejectSubmission = webMethod(Permissions.SiteMember, async (submissionId) => {
    const { role } = await assertEmployeeAccess('manageScheduling');
    if (!submissionId) throw new Error('BAD_REQUEST: חסר מזהה הגשה.');

    const submission = await wixData.get('AvailabilitySubmissions', submissionId, SA).catch(() => null);
    if (!submission) throw new Error('NOT_FOUND: ההגשה לא נמצאה.');
    if (submission.status === SUBMISSION_STATUS.REJECTED) return { ok: true };

    const dateKey = toDateKey(submission.date);
    await wixData.update('AvailabilitySubmissions', {
        ...submission,
        status: SUBMISSION_STATUS.REJECTED,
        managerOverride: true,
    }, SA);
    await cancelAssignmentsForSubmission(submissionId);
    await runScheduling(dateKey, dateKey);
    await publishSchedulingUpdate('reject-submission', { submissionId, dateKey });

    const target = await wixData.get('Dashboard_Roles', submission.employeeId, SA).catch(() => null);
    if (target?.phone) {
        const [y, m, d] = dateKey.split('-').map(Number);
        const dow = new Intl.DateTimeFormat('he-IL', { weekday: 'long' }).format(new Date(Date.UTC(y, m - 1, d)));
        await notifyShiftChange(target, 'employee_submission_rejected', {
            displayName: target.displayName || '',
            dow,
            date: `${d}.${m}.${y}`,
            portalLink: PORTAL_URL,
        }, dateKey);
    }

    // console.log(`[staffAdminService] rejectSubmission: ${submissionId} by ${role._id}`);
    return { ok: true };
});

/** Updates work type on an approved/scheduled submission. */
export const updateSubmissionWorkType = webMethod(Permissions.SiteMember, async (submissionId, workType) => {
    const { role } = await assertEmployeeAccess('manageScheduling');
    if (!submissionId) throw new Error('BAD_REQUEST: חסר מזהה הגשה.');

    const submission = await wixData.get('AvailabilitySubmissions', submissionId, SA).catch(() => null);
    if (!submission) throw new Error('NOT_FOUND: ההגשה לא נמצאה.');
    if (submission.status === SUBMISSION_STATUS.REJECTED) {
        throw new Error('CONFLICT: לא ניתן לעדכן הגשה שנדחתה.');
    }

    const normalizedWorkType = normalizeWorkType(workType);
    await wixData.update('AvailabilitySubmissions', { ...submission, workType: normalizedWorkType }, SA);

    const active = await wixData.query('ShiftAssignments')
        .eq('submissionId', submissionId)
        .ne('status', ASSIGNMENT_STATUS.CANCELLED)
        .limit(10)
        .find(SA)
        .catch(() => ({ items: [] }));
    for (const a of (active.items || [])) {
        await wixData.update('ShiftAssignments', { ...a, workType: normalizedWorkType }, SA);
    }

    await publishSchedulingUpdate('work-type-update', { submissionId });
    // console.log(`[staffAdminService] updateSubmissionWorkType: ${submissionId} → ${normalizedWorkType} by ${role._id}`);
    return { ok: true };
});
