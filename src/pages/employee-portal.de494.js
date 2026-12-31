/**
 * Employee Portal — page code (Modules A+B+C)
 *
 * Editor setup required:
 *  - Create a members-only page ("פורטל עובדים") and add the `employee-portal`
 *    custom element (source file: src/public/custom-elements/employee-portal.js).
 *  - This file assumes the element's ID is `#employeePortal1` (Wix's default
 *    ID for the first instance). If renamed in the editor, update
 *    PORTAL_ELEMENT_ID below.
 *  - IMPORTANT: once the element is added via the Wix Editor, Wix generates
 *    the actual page code file (e.g. "Employee Portal.abc12.js"). Copy the
 *    contents of this file into that generated file — this file is a
 *    reference implementation, not a page Wix picks up automatically.
 *
 * Data flow (same pattern as workshop-dashboard.js):
 *  - `portal-data` attribute ← getMyPortalData(); `admin-data` ← getStaffAdminData().
 *  - `portal-action` CustomEvents route to backend web methods; results pushed
 *    via `action-result`, then fresh data is re-pushed.
 *  - Realtime: subscribes to the `scheduling-updates` channel and refreshes
 *    all connected clients when scheduling data changes anywhere.
 */
import { subscribe } from 'wix-realtime';
import { authentication } from 'wix-members-frontend';
import {
    getMyPortalData,
    submitAvailability,
    withdrawAvailability,
    updateSubmission,
} from 'backend/employeeService.web.js';
import {
    requestShiftChange,
    acknowledgeShiftRequest,
} from 'backend/shiftChangeRequests.web.js';
import {
    loadSwapCandidates,
    requestShiftSwap,
    acknowledgeShiftSwap,
} from 'backend/shiftSwaps.web.js';
import {
    getStaffAdminData,
    saveEmployeeAdmin,
    updateEmployeeProfile,
    updateEmployeePermissions,
    updateSchedulingRule,
    updateDayFlags,
    updateHolidays,
    setHolidayMode,
    syncHolidaysNow,
    setDayNote,
    saveSketchSewingDay,
    deleteSketchSewingDay,
    updateAvailabilitySettings,
    getStaffTemplates,
    saveStaffTemplate,
    deleteStaffTemplate,
    sendAvailabilityNudge,
    manualAssign,
    cancelAssignment,
    swapAssignment,
    approveSubmission,
    rejectSubmission,
    updateSubmissionWorkType,
    listBookingStaff,
    linkEmployeeStaff,
    createEmployee,
    reorderEmployees,
    listVacations,
    saveEmployeeVacation,
    deleteEmployeeVacation,
    approveEmployeeVacation,
    rejectEmployeeVacation,
    decideAvailabilityRequest,
    listEmployeeUpcomingShifts,
    removeEmployeeUpcomingShifts,
    getWorkshopOrderGroups,
    saveOrderInternalNote,
} from 'backend/staffAdminService.web.js';
import {
    runSchedulingNow,
    runSchedulingForEmployees,
    respondToOffer,
    claimOpenCall,
    claimOpenCalls,
    claimOpenCallsWithHours,
} from 'backend/schedulingService.web.js';
import {
    getMyTimeEntries,
    approveMyMonth,
    getTeamTime,
    upsertTimeEntry,
    deleteTimeEntry,
    exportMonthCsv,
} from 'backend/timeClockService.web.js';
import {
    getMyMessages,
    listAllMessages,
    saveMessage,
    deleteMessage,
} from 'backend/messagingService.web.js';
import {
    getPendingRescheduleRequests,
    approveRescheduleRequest,
    rejectRescheduleRequest,
} from 'backend/rescheduleService.web.js';
import { addStudioJob, removeStudioJob } from 'backend/studioJobsService.web.js';
import { flushScheduleNotifications } from 'backend/scheduleNotify.web.js';
import { getScheduleRange, adminUpdateShiftHours, scheduleAssignQuoteStaff, scheduleSaveQuoteNotes, scheduleSetQuoteDuty } from 'backend/scheduleCalendarService.web.js';
import {
    getManualSessionPricing,
    createManualWorkshopOrder,
    cancelManualWorkshopOrder,
    markManualWorkshopOrderPaid,
    searchManualCustomers,
} from 'backend/manualOrderService.web.js';

const PORTAL_ELEMENT_ID = '#employeePortal1';
const REALTIME_DEBOUNCE_MS = 1500;
const ADMIN_BG_REFRESH_MS = 2500;

let __epLoadGeneration = 0;
let __epAdminGeneration = 0;
let __epLastAdminMonth = null;
let __epRealtimeTimer = null;
let __epSuppressRealtimeUntil = 0;
let __epIsRescheduleManager = false; // set from portal-data.user.permissions.manageScheduling
let __epCalRange = null;             // last calendar range requested by the CE (realtime refresh scope)
let __epAdminBgTimer = null;
let __epLastResultTs = 0;

$w.onReady(function () {
    // console.log('[employee-portal] $w.onReady fired');

    const portalEl = $w(PORTAL_ELEMENT_ID);
    if (!portalEl) {
        console.error(`[employee-portal] ELEMENT NOT FOUND: ${PORTAL_ELEMENT_ID}`);
        console.error('[employee-portal] Check: Custom Element on page, tag=employee-portal, ID matches PORTAL_ELEMENT_ID');
        return;
    }

    // console.log('[employee-portal] element found', {
//         id: PORTAL_ELEMENT_ID,
//         hasOn: typeof portalEl.on === 'function',
//         hasSetAttribute: typeof portalEl.setAttribute === 'function',
//     });

    portalEl.on('portal-action', (event) => {
        // console.log('[employee-portal] page ← portal-action', event.detail?.type, event.detail?.payload ?? '');
        handlePortalAction(portalEl, event.detail).catch((err) => {
            console.error('[employee-portal] Unhandled action error:', err?.message || err, err?.stack || '');
            pushActionResult(portalEl, {
                type: event.detail?.type || 'unknown',
                error: true,
                message: friendlyError(err),
            });
        });
    });

    subscribeToRealtime(portalEl);
    loadAndPushData(portalEl).catch((err) => {
        console.error('[employee-portal] loadAndPushData unhandled:', err?.message || err);
    });
});

/** Debounced refresh whenever any client changes scheduling data. */
function subscribeToRealtime(portalEl) {
    subscribe({ name: 'scheduling-updates' }, () => {
        if (Date.now() < __epSuppressRealtimeUntil) return;
        // console.log('[employee-portal] realtime scheduling-updates → refresh');
        clearTimeout(__epRealtimeTimer);
        __epRealtimeTimer = setTimeout(() => {
            loadAndPushData(portalEl);
            if (__epLastAdminMonth) loadAndPushAdminData(portalEl, __epLastAdminMonth);
            if (__epCalRange) loadAndPushCalendar(portalEl, __epCalRange.fromKey, __epCalRange.toKey);
        }, REALTIME_DEBOUNCE_MS);
    }).catch((err) => {
        console.warn('[employee-portal] realtime subscribe failed:', err?.message || err);
    });
}

function friendlyError(err) {
    const message = err?.message || String(err);
    // Backend errors carry a Hebrew explanation after the code prefix.
    const parts = message.split(':');
    if (parts.length > 1 && /[\u0590-\u05FF]/.test(parts.slice(1).join(':'))) {
        return parts.slice(1).join(':').trim();
    }
    return 'אירעה שגיאה. נסו שוב.';
}

async function loadAndPushData(portalEl) {
    const generation = ++__epLoadGeneration;
    const t0 = Date.now();
    // console.log('[employee-portal] loadAndPushData start', { generation });

    try {
        // console.log('[employee-portal] calling getMyPortalData()…');
        const data = await getMyPortalData();
        const elapsed = Date.now() - t0;

        if (generation !== __epLoadGeneration) {
            // console.log('[employee-portal] loadAndPushData stale — skipped', { generation, current: __epLoadGeneration });
            return;
        }

        // console.log('[employee-portal] getMyPortalData OK', {
//             elapsedMs: elapsed,
//             user: data?.user?.name,
//             roleType: data?.user?.roleType,
//             submissions: data?.submissions?.length ?? 0,
//             months: data?.months?.length ?? 0,
//             hasUser: !!data?.user,
//         });

        if (!data?.user) {
            console.error('[employee-portal] getMyPortalData returned no user object — CE will stay on loading');
        }

        const json = JSON.stringify({ ...data, __fetchedAt: Date.now() });
        // console.log('[employee-portal] setAttribute portal-data', { bytes: json.length });
        portalEl.setAttribute('portal-data', json);
        // console.log('[employee-portal] portal-data pushed successfully');

        __epIsRescheduleManager = !!data?.user?.permissions?.manageScheduling;
        if (__epIsRescheduleManager) {
            loadAndPushRescheduleData(portalEl).catch((err) => {
                console.error('[employee-portal] loadAndPushRescheduleData failed:', err?.message || err);
            });
        }
    } catch (err) {
        if (generation !== __epLoadGeneration) return;

        const message = err?.message || String(err);
        const elapsed = Date.now() - t0;
        console.error('[employee-portal] loadAndPushData FAILED', {
            elapsedMs: elapsed,
            message,
            stack: err?.stack || '(no stack)',
        });

        // Always push something to the CE — otherwise it stays on the loading spinner forever.
        const payload = message.startsWith('ACCESS_DENIED') || message.startsWith('PERMISSION_DENIED')
            ? { error: 'ACCESS_DENIED', message }
            : { error: 'LOAD_FAILED', message };

        // console.log('[employee-portal] pushing error state to CE:', payload.error);
        portalEl.setAttribute('portal-data', JSON.stringify({
            ...payload,
            __fetchedAt: Date.now(),
        }));
    }
}

async function loadAndPushAdminData(portalEl, monthKey) {
    const generation = ++__epAdminGeneration;
    __epLastAdminMonth = monthKey;
    try {
        const data = await getStaffAdminData(monthKey);
        if (generation !== __epAdminGeneration) return;
        // console.log('[employee-portal] page → admin-data pushed', {
//             month: data.monthKey,
//             employees: data.employees?.length ?? 0,
//         });
        portalEl.setAttribute('admin-data', JSON.stringify({
            ...data,
            __fetchedAt: Date.now(),
        }));
    } catch (err) {
        if (generation !== __epAdminGeneration) return;
        console.error('[employee-portal] Failed to load admin data:', err?.message || err);
    }
}

async function loadAndPushHoursData(portalEl, monthKey) {
    try {
        const data = await getMyTimeEntries(monthKey);
        // console.log('[employee-portal] page → hours-data pushed', {
//             month: data.monthKey,
//             entries: data.entries?.length ?? 0,
//         });
        portalEl.setAttribute('hours-data', JSON.stringify({
            ...data,
            __fetchedAt: Date.now(),
        }));
    } catch (err) {
        console.error('[employee-portal] Failed to load hours data:', err?.message || err);
        pushActionResult(portalEl, { type: 'loadMyHours', error: true, message: friendlyError(err) });
    }
}

async function loadAndPushTemplates(portalEl) {
    const templates = await getStaffTemplates();
    portalEl.setAttribute('templates-data', JSON.stringify(templates));
}

async function loadAndPushStaffList(portalEl) {
    const data = await listBookingStaff();
    const normalized = Array.isArray(data)
        ? { staffIds: data.map(s => s.staffId).filter(Boolean), staff: data, allEmployees: [] }
        : {
            staffIds: Array.isArray(data?.staffIds) ? data.staffIds : [],
            staff: Array.isArray(data?.staff) ? data.staff : [],
            allEmployees: Array.isArray(data?.allEmployees) ? data.allEmployees : [],
        };
    portalEl.setAttribute('staff-data', JSON.stringify({ ...normalized, __fetchedAt: Date.now() }));
}

async function loadAndPushTeamTime(portalEl, monthKey) {
    try {
        const data = await getTeamTime(monthKey);
        portalEl.setAttribute('team-time-data', JSON.stringify({ ...data, __fetchedAt: Date.now() }));
    } catch (err) {
        console.error('[employee-portal] Failed to load team time:', err?.message || err);
        pushActionResult(portalEl, { type: 'adminTeamTimeLoad', error: true, message: friendlyError(err) });
    }
}

async function loadAndPushMessages(portalEl) {
    try {
        const data = await getMyMessages();
        portalEl.setAttribute('messages-data', JSON.stringify({ ...data, __fetchedAt: Date.now() }));
    } catch (err) {
        console.error('[employee-portal] Failed to load messages:', err?.message || err);
        pushActionResult(portalEl, { type: 'loadMyMessages', error: true, message: friendlyError(err) });
    }
}

async function loadAndPushVacations(portalEl) {
    try {
        const vacations = await listVacations();
        portalEl.setAttribute('vacations-data', JSON.stringify(vacations));
    } catch (err) {
        console.error('[employee-portal] Failed to load vacations:', err?.message || err);
        pushActionResult(portalEl, { type: 'adminVacationsLoad', error: true, message: friendlyError(err) });
    }
}

/** Managers only (manageScheduling) — see backend/rescheduleService.web.js. */
async function loadAndPushRescheduleData(portalEl) {
    try {
        const items = await getPendingRescheduleRequests();
        portalEl.setAttribute('reschedule-data', JSON.stringify({ items, __fetchedAt: Date.now() }));
    } catch (err) {
        console.error('[employee-portal] Failed to load reschedule requests:', err?.message || err);
    }
}

async function loadAndPushAdminMessages(portalEl) {
    try {
        const messages = await listAllMessages();
        portalEl.setAttribute('messages-admin-data', JSON.stringify({ messages, __fetchedAt: Date.now() }));
    } catch (err) {
        console.error('[employee-portal] Failed to load admin messages:', err?.message || err);
        pushActionResult(portalEl, { type: 'adminMessagesLoad', error: true, message: friendlyError(err) });
    }
}

function pushActionResult(portalEl, result) {
    // Strictly increasing — the CE drops results whose __ts repeats.
    __epLastResultTs = Math.max(Date.now(), __epLastResultTs + 1);
    portalEl.setAttribute('action-result', JSON.stringify({
        ...result,
        __ts: __epLastResultTs,
    }));
}

/** Schedule calendar: light range read (week/month window or a single day after a mutation). */
async function loadAndPushCalendar(portalEl, fromKey, toKey) {
    try {
        const data = await getScheduleRange(fromKey, toKey);
        portalEl.setAttribute('calendar-data', JSON.stringify({ ...data, __fetchedAt: Date.now() }));
    } catch (err) {
        console.error('[employee-portal] Failed to load calendar range:', err?.message || err);
        portalEl.setAttribute('calendar-data', JSON.stringify({ error: true, fromKey, toKey, message: friendlyError(err), __fetchedAt: Date.now() }));
    }
}

/** Debounced background refresh of the month admin data (submissions table, tracker) — never blocks the UI. */
function scheduleBackgroundAdminRefresh(portalEl) {
    clearTimeout(__epAdminBgTimer);
    __epAdminBgTimer = setTimeout(() => {
        if (__epLastAdminMonth) loadAndPushAdminData(portalEl, __epLastAdminMonth);
    }, ADMIN_BG_REFRESH_MS);
}

/**
 * Runs one calendar mutation: pushes an opId-tagged result immediately (the CE already
 * applied it optimistically), then refreshes only the affected day.
 */
async function runCalendarMutation(portalEl, type, payload, fn) {
    const opId = payload?.opId;
    try {
        const r = (await fn()) || {};
        const failed = r.ok === false || r.blocked || r.needsConfirm;
        pushActionResult(portalEl, {
            ...r,
            type,
            opId,
            dateKey: payload?.dateKey,
            startTime: payload?.startTime,
            endTime: payload?.endTime,
            ok: !failed,
            ...(failed ? { error: true, message: r.reason || r.message } : {}),
        });
    } catch (err) {
        pushActionResult(portalEl, { type, opId, dateKey: payload?.dateKey, error: true, message: friendlyError(err) });
    }
    if (payload?.dateKey) await loadAndPushCalendar(portalEl, payload.dateKey, payload.dateKey);
    scheduleBackgroundAdminRefresh(portalEl);
}

async function handleCalendarAction(portalEl, type, payload) {
    const p = payload || {};
    switch (type) {
        case 'calendarLoadRange':
            __epCalRange = { fromKey: p.fromKey, toKey: p.toKey };
            await loadAndPushCalendar(portalEl, p.fromKey, p.toKey);
            return;
        case 'calendarAssign':
            return runCalendarMutation(portalEl, type, p, () => manualAssign(p.dateKey, p.workshopTypeIds || [], p.employeeId, p.workType, {
                notify: p.notify !== false,
                sessionStart: p.sessionStart,
                submissionId: p.submissionId,
            }));
        case 'calendarRemove':
            return runCalendarMutation(portalEl, type, p, () => cancelAssignment(p.dateKey, p.workshopTypeId, p.employeeId, p.disposition || 'restore', {
                notify: p.notify !== false,
                sessionStart: p.sessionStart,
            }));
        case 'calendarSwap':
            return runCalendarMutation(portalEl, type, p, () => swapAssignment(p.dateKey, p.workshopTypeId, p.fromEmployeeId, p.toEmployeeId, {
                notifyFrom: p.notify !== false,
                notifyTo: p.notify !== false,
                workType: p.workType,
                sessionStart: p.sessionStart,
                submissionId: p.submissionId,
            }));
        case 'calendarStudioAdd':
            return runCalendarMutation(portalEl, type, p, () => addStudioJob(p.dateKey, p.employeeId, p.job, { notify: p.notify !== false }));
        case 'calendarStudioRemove':
            return runCalendarMutation(portalEl, type, p, () => removeStudioJob(p.jobId, { notify: p.notify !== false }));
        case 'calendarUpdateHours':
            return runCalendarMutation(portalEl, type, p, () => adminUpdateShiftHours(p.submissionId, p.startTime, p.endTime));
        case 'calendarQuoteAssign':
            return runCalendarMutation(portalEl, type, p, () => scheduleAssignQuoteStaff(p.eventId, p.employeeId, true));
        case 'calendarQuoteRemove':
            return runCalendarMutation(portalEl, type, p, () => scheduleAssignQuoteStaff(p.eventId, p.employeeId, false));
        case 'calendarQuoteDuty':
            return runCalendarMutation(portalEl, type, p, () => scheduleSetQuoteDuty(p.eventId, p.addonId, p.staffIds));
        case 'calendarQuoteNotes':
            return runCalendarMutation(portalEl, type, p, () => scheduleSaveQuoteNotes(p.eventId, p.notes, p.visible));
        case 'calendarDayFlags':
            return runCalendarMutation(portalEl, type, p, () => updateDayFlags(p.dateKey, p.flags));
        case 'calendarHolidayMode':
            return runCalendarMutation(portalEl, type, p, () => setHolidayMode(p.dateKey, p.mode, p.shortStart, p.shortEnd));
        case 'calendarDayNote':
            return runCalendarMutation(portalEl, type, p, () => setDayNote(p.dateKey, p.message || ''));
        case 'calendarSketchDuty':
            return runCalendarMutation(portalEl, type, p, () => saveSketchSewingDay(p.dateKey, p.startTime, p.endTime, !!p.confirmOverlap));
        case 'calendarSketchDelete':
            return runCalendarMutation(portalEl, type, p, () => deleteSketchSewingDay(p.dateKey));
        case 'calendarOrderNote':
            try {
                const r = await saveOrderInternalNote(p.orderId, p.text);
                pushActionResult(portalEl, { type, opId: p.opId, orderId: p.orderId, ok: true, internalNotes: r?.internalNotes ?? p.text });
            } catch (err) {
                pushActionResult(portalEl, { type, opId: p.opId, orderId: p.orderId, error: true, message: friendlyError(err) });
            }
            return;
        case 'calendarManualPricing':
            try {
                const data = await getManualSessionPricing(p.dateKey, p.workshopTypeId, p.sessionStart);
                pushActionResult(portalEl, { type, opId: p.opId, ok: true, data });
            } catch (err) {
                pushActionResult(portalEl, { type, opId: p.opId, error: true, message: friendlyError(err) });
            }
            return;
        case 'calendarSearchContacts':
            try {
                const contacts = await searchManualCustomers(p.query || '');
                pushActionResult(portalEl, { type, seq: p.seq, ok: true, contacts });
            } catch (err) {
                pushActionResult(portalEl, { type, seq: p.seq, error: true, message: friendlyError(err) });
            }
            return;
        case 'calendarAddManualCustomer':
            return runCalendarMutation(portalEl, type, p, () => createManualWorkshopOrder(p.order));
        case 'calendarMarkManualPaid':
            return runCalendarMutation(portalEl, type, p, () => markManualWorkshopOrderPaid(p.orderId));
        case 'calendarCancelManualOrder':
            return runCalendarMutation(portalEl, type, p, () => cancelManualWorkshopOrder(p.orderId));
        default:
            console.warn('[employee-portal] Unknown calendar action:', type);
    }
}

// Pure read/load actions never write to the CMS — no need to suppress the
// realtime echo for these, and they're harmless if another client's realtime
// update refreshes concurrently.
const READ_ONLY_ACTION_TYPES = new Set([
    'refresh',
    'promptLogin',
    'loadSwapCandidates',
    'loadMyHours',
    'loadMyMessages',
    'adminMessagesLoad',
    'adminVacationsLoad',
    'adminLoad',
    'adminListEmployeeShifts',
    'adminStaffLoad',
    'adminTeamTimeLoad',
    'adminTemplatesLoad',
    'adminLoadWorkshopOrders',
    'calendarLoadRange',
    'calendarManualPricing',
    'calendarSearchContacts',
]);

async function handlePortalAction(portalEl, detail) {
    const { type, payload } = detail || {};
    if (!type) return;

    // Every mutating action suppresses this client's own realtime-triggered
    // refresh for a few seconds — we already refetch directly below, so
    // reacting to our own change's realtime echo on top of that just causes
    // an extra redundant refresh/render.
    if (!READ_ONLY_ACTION_TYPES.has(type)) {
        __epSuppressRealtimeUntil = Date.now() + 4000;
    }

    if (type.startsWith('calendar')) {
        await handleCalendarAction(portalEl, type, payload);
        return;
    }

    let refreshPortal = true;
    let refreshAdmin = !!__epLastAdminMonth;

    switch (type) {
        case 'refresh':
            break;

        case 'promptLogin':
            refreshPortal = false;
            refreshAdmin = false;
            try {
                await authentication.promptLogin({ mode: 'login', modal: true });
                await loadAndPushData(portalEl);
            } catch (err) {
                console.warn('[employee-portal] promptLogin cancelled/failed:', err?.message || err);
            }
            return;

        case 'submitAvailability': {
            const result = await submitAvailability(payload?.shifts || []);
            // console.log('[employee-portal] submitAvailability result', result);
            pushActionResult(portalEl, { type, ...result });
            break;
        }

        case 'submitCalendarSelection': {
            const result = await submitAvailability(payload?.shifts || [], payload?.dayOffDates || []);
            if (result.code === 'QUOTA_INCOMPLETE') {
                pushActionResult(portalEl, { type, code: result.code, missing: result.missing });
            } else if (!result.ok) {
                pushActionResult(portalEl, {
                    type,
                    error: true,
                    message: result.errors?.[0]?.message || 'ההגשה נדחתה — בדקו את הכללים.',
                });
            } else {
                pushActionResult(portalEl, { type, ...result });
            }
            break;
        }

        case 'withdrawAvailability': {
            await withdrawAvailability(payload?.id);
            pushActionResult(portalEl, { type, ok: true });
            break;
        }

        case 'updateSubmission': {
            const result = await updateSubmission(payload?.id, payload?.patch);
            pushActionResult(portalEl, { type, ...result });
            break;
        }

        case 'requestShiftChange': {
            const result = await requestShiftChange(payload?.submissionId, payload?.payload);
            pushActionResult(portalEl, { type, ...result });
            break;
        }

        case 'acknowledgeShiftRequest': {
            const result = await acknowledgeShiftRequest(payload?.requestId);
            pushActionResult(portalEl, { type, ...result });
            break;
        }

        case 'loadSwapCandidates': {
            const result = await loadSwapCandidates(payload?.submissionId);
            pushActionResult(portalEl, { type, ...result });
            refreshPortal = false;
            refreshAdmin = false;
            return;
        }

        case 'createSwapRequest': {
            const result = await requestShiftSwap(payload?.submissionId, payload?.targetEmployeeId);
            pushActionResult(portalEl, { type, ...result });
            break;
        }

        case 'acknowledgeShiftSwap': {
            const result = await acknowledgeShiftSwap(payload?.swapId);
            pushActionResult(portalEl, { type, ...result });
            break;
        }

        case 'respondToOffer': {
            const result = await respondToOffer(payload?.offerId, !!payload?.accept);
            pushActionResult(portalEl, { type, ...result });
            break;
        }

        case 'claimOpenCall': {
            const result = await claimOpenCall(payload?.callId);
            pushActionResult(portalEl, { type, ...result });
            break;
        }

        case 'claimOpenCalls': {
            const result = await claimOpenCalls(payload?.callIds || []);
            pushActionResult(portalEl, { type, ...result });
            break;
        }

        case 'claimOpenCallsWithHours': {
            const result = await claimOpenCallsWithHours(payload?.requests || []);
            pushActionResult(portalEl, { type, ...result });
            break;
        }

        // --- Hours tab actions (timeClockService) ---

        case 'loadMyHours':
            refreshPortal = false;
            refreshAdmin = false;
            await loadAndPushHoursData(portalEl, payload?.monthKey);
            return;

        case 'approveMyMonth': {
            const result = await approveMyMonth(payload?.monthKey);
            pushActionResult(portalEl, { type, ...result });
            refreshPortal = false;
            refreshAdmin = false;
            await loadAndPushHoursData(portalEl, payload?.monthKey);
            break;
        }

        // --- Messaging (messagingService) ---

        case 'loadMyMessages':
            refreshPortal = false;
            refreshAdmin = false;
            await loadAndPushMessages(portalEl);
            return;

        case 'adminMessagesLoad':
            refreshPortal = false;
            refreshAdmin = false;
            await loadAndPushAdminMessages(portalEl);
            return;

        case 'adminMessageSave': {
            const result = await saveMessage(payload?.message);
            pushActionResult(portalEl, { type, ...result });
            refreshPortal = false;
            refreshAdmin = false;
            await loadAndPushAdminMessages(portalEl);
            break;
        }

        case 'adminMessageDelete': {
            const result = await deleteMessage(payload?.messageId);
            pushActionResult(portalEl, { type, ...result });
            refreshPortal = false;
            refreshAdmin = false;
            await loadAndPushAdminMessages(portalEl);
            break;
        }

        case 'adminVacationsLoad':
            refreshPortal = false;
            refreshAdmin = false;
            await loadAndPushVacations(portalEl);
            return;

        case 'adminSaveVacation': {
            const result = await saveEmployeeVacation(payload?.vacation);
            pushActionResult(portalEl, { type, ...result });
            refreshPortal = false;
            refreshAdmin = true; // pending-vacations badge count may have changed
            await loadAndPushVacations(portalEl);
            break;
        }

        case 'adminDeleteVacation': {
            const result = await deleteEmployeeVacation(payload?.vacationId);
            pushActionResult(portalEl, { type, ...result });
            refreshPortal = false;
            refreshAdmin = true;
            await loadAndPushVacations(portalEl);
            break;
        }

        case 'adminApproveVacation': {
            const result = await approveEmployeeVacation(payload?.vacationId, payload?.managerComment || '');
            pushActionResult(portalEl, { type, ...result });
            refreshAdmin = true;
            await loadAndPushVacations(portalEl);
            break;
        }

        case 'adminRejectVacation': {
            const result = await rejectEmployeeVacation(payload?.vacationId, payload?.managerComment || '');
            pushActionResult(portalEl, { type, ...result });
            refreshAdmin = true;
            await loadAndPushVacations(portalEl);
            break;
        }

        case 'adminDecideAvailability': {
            const result = await decideAvailabilityRequest(payload?.requestId, !!payload?.approve, payload?.managerComment || '');
            pushActionResult(portalEl, { type, ...result });
            refreshAdmin = true;
            break;
        }

        // --- Admin tab actions (staffAdminService / schedulingService) ---

        case 'adminLoad':
            refreshPortal = false;
            refreshAdmin = false;
            await loadAndPushAdminData(portalEl, payload?.monthKey);
            return;

        case 'adminSaveEmployee': {
            const result = await saveEmployeeAdmin(payload?.roleId, payload?.patch, payload?.permissions || null);
            pushActionResult(portalEl, { type, ...result });
            refreshPortal = false;
            refreshAdmin = false;
            break;
        }

        case 'adminUpdateEmployee': {
            const result = await updateEmployeeProfile(payload?.roleId, payload?.patch);
            pushActionResult(portalEl, { type, ...result });
            refreshPortal = false;
            refreshAdmin = true;
            break;
        }

        case 'adminDeactivateEmployee': {
            await updateEmployeeProfile(payload?.roleId, { active: false });
            let removed = 0;
            if (payload?.removeShifts) {
                const rm = await removeEmployeeUpcomingShifts(payload.roleId);
                removed = rm?.removed || 0;
            }
            pushActionResult(portalEl, { type, ok: true, removed });
            refreshPortal = false;
            refreshAdmin = true;
            break;
        }

        case 'adminUpdateEmployeePermissions': {
            const result = await updateEmployeePermissions(payload?.roleId, payload?.permissions);
            pushActionResult(portalEl, { type, ...result });
            refreshPortal = false;
            refreshAdmin = true;
            break;
        }

        case 'adminListEmployeeShifts': {
            const result = await listEmployeeUpcomingShifts(payload?.roleId);
            pushActionResult(portalEl, { type, ...result, roleId: payload?.roleId });
            refreshPortal = false;
            refreshAdmin = false;
            return;
        }

        case 'adminRemoveEmployeeShifts': {
            const result = await removeEmployeeUpcomingShifts(payload?.roleId);
            pushActionResult(portalEl, { type, ...result, roleId: payload?.roleId });
            refreshPortal = false;
            refreshAdmin = true;
            break;
        }

        case 'adminStaffLoad':
            refreshPortal = false;
            refreshAdmin = false;
            await loadAndPushStaffList(portalEl);
            return;

        case 'adminReorderEmployees': {
            const result = await reorderEmployees(payload?.roleIds);
            pushActionResult(portalEl, { type, ...result });
            refreshPortal = false;
            refreshAdmin = false;
            return;
        }

        case 'adminLinkStaff': {
            const result = await linkEmployeeStaff(payload?.staffId, payload?.patch);
            pushActionResult(portalEl, { type, ...result });
            refreshPortal = false;
            refreshAdmin = true;
            await loadAndPushStaffList(portalEl);
            break;
        }

        case 'adminCreateEmployee': {
            const result = await createEmployee(payload?.input);
            pushActionResult(portalEl, { type, ...result });
            refreshPortal = false;
            refreshAdmin = true;
            await loadAndPushStaffList(portalEl);
            break;
        }

        case 'adminSaveDraft': {
            const savedKeys = [];
            const failed = [];
            const warnings = [];
            const opts = { notify: payload?.notify !== false, deferFlush: true };
            for (const item of (payload?.items || [])) {
                try {
                    const r = item.kind === 'studio'
                        ? await addStudioJob(item.dateKey, item.employeeId, item.job, opts)
                        : await manualAssign(item.dateKey, item.workshopTypeIds || [], item.employeeId, 'WORKSHOP', { ...opts, submissionId: item.submissionId });
                    if (r?.ok === false || r?.blocked) failed.push(`${item.dateKey}: ${r.reason || r.message || 'נכשל'}`);
                    else savedKeys.push(...(item.keys || []));
                    if (r?.warning) warnings.push(r.warning);
                } catch (err) {
                    failed.push(`${item.dateKey}: ${friendlyError(err)}`);
                }
            }
            // One flush at the end → a single digest message per employee.
            if (opts.notify && savedKeys.length) {
                await flushScheduleNotifications().catch(err => console.error('[employee-portal] flush failed:', err?.message || err));
            }
            pushActionResult(portalEl, failed.length
                ? { type, savedKeys, error: true, message: `חלק מהשיבוצים לא נשמרו — ${failed.join(' · ')}` }
                : { type, savedKeys, ok: true, warning: warnings.join(' ') });
            refreshPortal = false;
            refreshAdmin = true;
            break;
        }

        case 'adminStudioRemove': {
            const result = await removeStudioJob(payload?.jobId, { notify: payload?.notify !== false });
            pushActionResult(portalEl, { type, ...result });
            refreshPortal = false;
            refreshAdmin = true;
            break;
        }

        case 'adminTeamTimeLoad':
            refreshPortal = false;
            refreshAdmin = false;
            await loadAndPushTeamTime(portalEl, payload?.monthKey);
            return;

        case 'adminTeamTimeUpsert': {
            const result = await upsertTimeEntry(payload?.entry);
            pushActionResult(portalEl, { type, ...result });
            refreshPortal = false;
            refreshAdmin = false;
            await loadAndPushTeamTime(portalEl, payload?.monthKey);
            break;
        }

        case 'adminTeamTimeDelete': {
            const result = await deleteTimeEntry(payload?.entryId);
            pushActionResult(portalEl, { type, ...result });
            refreshPortal = false;
            refreshAdmin = false;
            await loadAndPushTeamTime(portalEl, payload?.monthKey);
            break;
        }

        case 'adminTeamTimeExport': {
            const result = await exportMonthCsv(payload?.monthKey);
            pushActionResult(portalEl, { type, ...result });
            refreshPortal = false;
            refreshAdmin = false;
            break;
        }

        case 'adminUpdateRule': {
            const result = await updateSchedulingRule(payload?.workshopTypeId, payload?.patch);
            pushActionResult(portalEl, { type, ...result });
            refreshPortal = false;
            refreshAdmin = true;
            break;
        }

        case 'adminUpdateSettings': {
            const result = await updateAvailabilitySettings(payload?.patch);
            pushActionResult(portalEl, { type, ...result });
            refreshPortal = true;
            refreshAdmin = true;
            break;
        }

        case 'adminUpdateHolidays': {
            const result = await updateHolidays(payload?.holidays || []);
            pushActionResult(portalEl, { type, ...result });
            refreshPortal = true;
            refreshAdmin = true;
            break;
        }

        case 'adminTemplatesLoad':
            refreshPortal = false;
            refreshAdmin = false;
            await loadAndPushTemplates(portalEl);
            return;

        case 'adminTemplateSave': {
            const result = await saveStaffTemplate(payload?.template);
            pushActionResult(portalEl, { type, ok: true, template: result });
            refreshPortal = false;
            refreshAdmin = false;
            await loadAndPushTemplates(portalEl);
            break;
        }

        case 'adminTemplateDelete': {
            const result = await deleteStaffTemplate(payload?.templateId);
            pushActionResult(portalEl, { type, ...result });
            refreshPortal = false;
            refreshAdmin = false;
            await loadAndPushTemplates(portalEl);
            break;
        }

        case 'adminDayFlags': {
            const result = await updateDayFlags(payload?.dateKey, payload?.flags);
            pushActionResult(portalEl, { type, ...result });
            refreshAdmin = true;
            break;
        }

        case 'adminSetHolidayMode': {
            const result = await setHolidayMode(payload?.dateKey, payload?.mode, payload?.shortStart, payload?.shortEnd);
            pushActionResult(portalEl, { type, ...result });
            refreshPortal = true;
            refreshAdmin = true;
            break;
        }

        case 'adminSyncHolidays': {
            const result = await syncHolidaysNow(payload?.year);
            pushActionResult(portalEl, { type, ...result });
            refreshPortal = true;
            refreshAdmin = true;
            break;
        }

        case 'adminSaveDayNote': {
            const result = await setDayNote(payload?.dateKey, payload?.message || '');
            pushActionResult(portalEl, { type, ...result });
            refreshPortal = true;
            refreshAdmin = true;
            break;
        }

        case 'adminSaveSketchDuty': {
            const result = await saveSketchSewingDay(payload?.dateKey, payload?.startTime, payload?.endTime, !!payload?.confirmOverlap);
            pushActionResult(portalEl, {
                type,
                ...result,
                dateKey: payload?.dateKey,
                startTime: payload?.startTime,
                endTime: payload?.endTime,
            });
            // Needs a second confirm click first — don't refetch/collapse the day panel yet.
            refreshPortal = !result?.needsConfirm;
            refreshAdmin = !result?.needsConfirm;
            break;
        }

        case 'adminDeleteSketchDuty': {
            const result = await deleteSketchSewingDay(payload?.dateKey);
            pushActionResult(portalEl, { type, ...result });
            refreshPortal = true;
            refreshAdmin = true;
            break;
        }

        case 'adminNudge': {
            const result = await sendAvailabilityNudge(payload?.roleIds, payload?.monthKey);
            pushActionResult(portalEl, { type, ...result });
            refreshPortal = false;
            refreshAdmin = false;
            break;
        }

        case 'adminManualAssign': {
            const result = await manualAssign(payload?.dateKey, payload?.workshopTypeIds || [], payload?.employeeId, payload?.workType, {
                notify: payload?.notify !== false,
                taskType: payload?.taskType || null,
                shiftNote: payload?.shiftNote || '',
            });
            pushActionResult(portalEl, { type, ...result });
            refreshAdmin = true;
            break;
        }

        case 'adminApproveSubmission': {
            const result = await approveSubmission(payload?.submissionId, payload?.workshopTypeId, payload?.workType);
            pushActionResult(portalEl, { type, ...result });
            refreshAdmin = true;
            break;
        }

        case 'adminRejectSubmission': {
            const result = await rejectSubmission(payload?.submissionId);
            pushActionResult(portalEl, { type, ...result });
            refreshAdmin = true;
            break;
        }

        case 'adminUpdateWorkType': {
            const result = await updateSubmissionWorkType(payload?.submissionId, payload?.workType);
            pushActionResult(portalEl, { type, ...result });
            refreshAdmin = true;
            break;
        }

        case 'adminCancelAssignment': {
            const result = await cancelAssignment(
                payload?.dateKey,
                payload?.workshopTypeId,
                payload?.employeeId,
                payload?.disposition || 'restore',
                { notify: payload?.notify !== false },
            );
            pushActionResult(portalEl, { type, ...result });
            refreshAdmin = true;
            break;
        }

        case 'adminSwapAssignment': {
            const result = await swapAssignment(
                payload?.dateKey,
                payload?.workshopTypeId,
                payload?.fromEmployeeId,
                payload?.toEmployeeId,
                {
                    notifyFrom: payload?.notifyFrom !== false,
                    notifyTo: payload?.notifyTo !== false,
                    fromDisposition: payload?.fromDisposition || 'restore',
                    workType: payload?.workType,
                    taskType: payload?.taskType,
                    shiftNote: payload?.shiftNote,
                    sessionStart: payload?.sessionStart,
                },
            );
            pushActionResult(portalEl, { type, ...result });
            // A blocked swap (conflict) doesn't mutate anything — skip the refetch/collapse.
            refreshAdmin = !result?.blocked;
            break;
        }

        case 'adminLoadWorkshopOrders': {
            try {
                const groups = await getWorkshopOrderGroups(payload?.dateKey, payload?.workshopTypeId, payload?.sessionStart);
                pushActionResult(portalEl, { type, ok: true, key: payload?.key, groups });
            } catch (err) {
                pushActionResult(portalEl, { type, ok: false, key: payload?.key, message: friendlyError(err) });
            }
            refreshPortal = false;
            refreshAdmin = false;
            break;
        }

        case 'adminRunScheduling': {
            const result = await runSchedulingNow(payload?.scope);
            pushActionResult(portalEl, { type, ...result });
            refreshAdmin = true;
            break;
        }

        case 'adminRunSchedulingForEmployees': {
            const result = await runSchedulingForEmployees(payload?.fromKey, payload?.toKey, payload?.employeeIds || []);
            pushActionResult(portalEl, { type, ...result });
            refreshAdmin = true;
            break;
        }

        case 'rescheduleApprove': {
            refreshPortal = false;
            refreshAdmin = false;
            try {
                const result = await approveRescheduleRequest(payload?.orderId, payload?.manualActionConfirmed === true);
                pushActionResult(portalEl, { type, ok: true, ...result });
            } catch (err) {
                pushActionResult(portalEl, { type, error: true, message: friendlyError(err) });
            }
            if (__epIsRescheduleManager) await loadAndPushRescheduleData(portalEl);
            break;
        }

        case 'rescheduleReject': {
            refreshPortal = false;
            refreshAdmin = false;
            try {
                const result = await rejectRescheduleRequest(payload?.orderId, payload?.reason || '');
                pushActionResult(portalEl, { type, ok: true, ...result });
            } catch (err) {
                pushActionResult(portalEl, { type, error: true, message: friendlyError(err) });
            }
            if (__epIsRescheduleManager) await loadAndPushRescheduleData(portalEl);
            break;
        }

        default:
            console.warn('[employee-portal] Unknown portal-action type:', type);
            return;
    }

    // Mutations re-fetch so both tabs reflect authoritative state.
    if (refreshPortal) await loadAndPushData(portalEl);
    if (refreshAdmin && __epLastAdminMonth) await loadAndPushAdminData(portalEl, __epLastAdminMonth);
}
