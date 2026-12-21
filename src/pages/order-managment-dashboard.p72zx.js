import {
    getInitialDashboardData,
    getCurrentDashboardUser,
    updateSketchState,
    deleteSketchImage,
    replaceSketchImage,
    updateSketchFrameType,
    updateOrderInternalNotes,
    sendDashboardWhatsApp,
    sendQuoteSketchLinkFromDashboard,
    saveTemplate,
    deleteTemplate,
    getSketchDownloadUrl,
    debugOrderMatch,
    resendPromoCoupon,
    cancelPromoCouponNoShow,
    cancelRescheduleRequest,
    approveRescheduleRequest,
    rejectRescheduleRequest,
    searchDashboardOrders,
    getPickupQueue,
    getOrderPromoCouponTags,
    reprintCheckinReceipts,
    setSketchUploadOverride,
    getTodayPickups,
    updateSketchSize,
} from 'backend/dashboardService.web.js';

import {
    markReadyForPickup,
    markItemsCollected,
    resetCollectedItems,
} from 'backend/pickupService.web.js';

import {
    uploadCeramicPhotoFromDashboard,
    addCeramicPieceFromDashboard,
} from 'backend/ceramicPhotoService.web.js';

import {
    getStaffAdminData,
    updateEmployeeProfile,
    sendAvailabilityNudge,
} from 'backend/staffAdminService.web.js';

import { initiateAdminOtp } from 'backend/bookingService.web.js';

import { authentication } from 'wix-members-frontend';

import wixLocation from 'wix-location';

const DASHBOARD_ELEMENT_ID = '#workshopsDashboard1';

const VELO_DEBUG_BUILD = '2026-07-28-staff-tab-v2';

function veloStaffDebug(label, payload) {

    // console.log(`[staff-admin][velo] ${label}`, payload);

}

let __wdLoadInFlight = null;

let __wdDashboardCallsBlocked = false;

let __wdLoadGeneration = 0;

// Remembers the last filters used (e.g. { includeAllOrders: true } from the

// dashboard's "show all orders" toggle), so that reloads triggered by a

// mutation (sketch update, notes, WhatsApp, templates) keep respecting the

// user's current toggle state instead of silently resetting it.

let __wdLastFilters = {};

// --- Global order search ("חיפוש לפי שם / טלפון / מספר הזמנה") ------------
let __wdSearchGeneration = 0;

// --- "איסוף פריטים" pickup queue — __wdPickupQueueLoaded tracks whether the
// tab has been opened at least once, so markReadyForPickup/markItemsCollected
// know whether to also refresh it (avoids an unnecessary call when the tab
// was never opened).
let __wdPickupQueueLoaded = false;
let __wdPickupQueueGeneration = 0;

$w.onReady(function () {

    veloStaffDebug('onReady', { build: VELO_DEBUG_BUILD, elementId: DASHBOARD_ELEMENT_ID });

    const dashboardEl = $w(DASHBOARD_ELEMENT_ID);

    if (!dashboardEl) {

        console.error(`[staff-admin][velo] ELEMENT_NOT_FOUND — ${DASHBOARD_ELEMENT_ID} missing on page`);

        return;

    }

    if (!authentication.loggedIn()) {

        denyDashboardAccess(dashboardEl);

        return;

    }

    // Standalone permission probe — runs even if CE file is stale.

    getCurrentDashboardUser()

        .then((user) => {

            const p = user?.permissions || {};

            veloStaffDebug('getCurrentDashboardUser', {

                name: user?.name,

                email: user?.email,

                role: user?.role,

                viewDashboard: p.viewDashboard,

                manageEmployees: p.manageEmployees,

                manageScheduling: p.manageScheduling,

                viewTeamSchedule: p.viewTeamSchedule,

            });

        })

        .catch((err) => {

            veloStaffDebug('getCurrentDashboardUser FAILED', { message: err?.message || String(err) });

        });

    dashboardEl.on('dashboard-action', (event) => {

        const type = event?.detail?.type;

        if (type && String(type).startsWith('staffAdmin:')) {

            veloStaffDebug('action received', { type, payload: event.detail?.payload });

        }

        handleDashboardAction(dashboardEl, event.detail).catch((err) => {

            console.error('[staff-admin][velo] action error:', err?.message || err);

        });

    });

    loadAndPushData(dashboardEl);

});

function denyDashboardAccess(dashboardEl) {

    if (__wdDashboardCallsBlocked) return;

    __wdDashboardCallsBlocked = true;

    dashboardEl.setAttribute('dashboard-data', JSON.stringify({

        error: 'ACCESS_DENIED',

        __fetchedAt: Date.now(),

    }));

}

function isDashboardPermissionError(message) {

    return message.startsWith('ACCESS_DENIED')

        || message.includes('No permission to access the web-method');

}

async function loadAndPushData(dashboardEl, filters) {

    if (__wdDashboardCallsBlocked || !authentication.loggedIn()) {

        denyDashboardAccess(dashboardEl);

        return;

    }

    const generation = ++__wdLoadGeneration;

    const requestFilters = filters || {};

    const run = async () => {

        try {

            veloStaffDebug('getInitialDashboardData start', { filters: requestFilters });

            const data = await getInitialDashboardData(requestFilters);

            if (generation !== __wdLoadGeneration) return;

            const p = data?.currentUser?.permissions || {};

            veloStaffDebug('getInitialDashboardData ok', {

                workshops: (data?.workshops || []).length,

                orders: (data?.orders || []).length,

                currentUser: data?.currentUser ? {

                    name: data.currentUser.name,

                    role: data.currentUser.role,

                    manageEmployees: p.manageEmployees,

                } : null,

            });

            dashboardEl.setAttribute('dashboard-data', JSON.stringify({

                ...data,

                __fetchedAt: Date.now(),

            }));

        } catch (err) {

            if (generation !== __wdLoadGeneration) return;

            const message = err?.message || String(err);

            veloStaffDebug('getInitialDashboardData FAILED', { message });

            if (isDashboardPermissionError(message)) {

                denyDashboardAccess(dashboardEl);

            }

        } finally {

            if (generation === __wdLoadGeneration) {

                __wdLoadInFlight = null;

            }

        }

    };

    __wdLoadInFlight = run();

    return __wdLoadInFlight;

}

async function runOrderSearch(dashboardEl, query) {
    const generation = ++__wdSearchGeneration;
    try {
        veloStaffDebug('searchDashboardOrders start', { query });
        const data = await searchDashboardOrders(query);
        if (generation !== __wdSearchGeneration) return;
        dashboardEl.setAttribute('order-search-results', JSON.stringify({
            query,
            ...data,
            __fetchedAt: Date.now(),
        }));
    } catch (err) {
        if (generation !== __wdSearchGeneration) return;
        console.error('[order-managment-dashboard-velo] searchDashboardOrders failed:', err?.message || err);
        dashboardEl.setAttribute('order-search-results', JSON.stringify({
            query,
            error: err?.message || String(err),
            __fetchedAt: Date.now(),
        }));
    }
}

let __wdPromoTagGeneration = 0;

async function loadAndPushPromoCouponTags(dashboardEl, orderIds, requestId) {
    const generation = ++__wdPromoTagGeneration;
    try {
        const data = await getOrderPromoCouponTags(orderIds);
        if (generation !== __wdPromoTagGeneration) return;
        dashboardEl.setAttribute('order-promo-coupons', JSON.stringify({
            requestId: requestId || null,
            coupons: data?.coupons || {},
            orderIds: orderIds || [],
            __fetchedAt: Date.now(),
        }));
    } catch (err) {
        if (generation !== __wdPromoTagGeneration) return;
        console.error('[order-managment-dashboard-velo] getOrderPromoCouponTags failed:', err?.message || err);
        dashboardEl.setAttribute('order-promo-coupons', JSON.stringify({
            requestId: requestId || null,
            error: err?.message || String(err),
            orderIds: orderIds || [],
            __fetchedAt: Date.now(),
        }));
    }
}

async function loadAndPushTodayPickups(dashboardEl) {
    try {
        const data = await getTodayPickups();
        dashboardEl.setAttribute('today-pickups', JSON.stringify({ ...data, __fetchedAt: Date.now() }));
    } catch (err) {
        console.error('[order-managment-dashboard-velo] getTodayPickups failed:', err?.message || err);
        dashboardEl.setAttribute('today-pickups', JSON.stringify({ error: err?.message || String(err), __fetchedAt: Date.now() }));
    }
}

async function loadAndPushPickupQueue(dashboardEl) {
    const generation = ++__wdPickupQueueGeneration;
    try {
        veloStaffDebug('getPickupQueue start', {});
        const data = await getPickupQueue();
        if (generation !== __wdPickupQueueGeneration) return;
        dashboardEl.setAttribute('pickup-queue-data', JSON.stringify({
            ...data,
            __fetchedAt: Date.now(),
        }));
    } catch (err) {
        if (generation !== __wdPickupQueueGeneration) return;
        console.error('[order-managment-dashboard-velo] getPickupQueue failed:', err?.message || err);
        dashboardEl.setAttribute('pickup-queue-data', JSON.stringify({
            error: err?.message || String(err),
            __fetchedAt: Date.now(),
        }));
    }
}

// --- Staff & Shifts tab (Phase 2, Module B core) — isolated from the order

// dashboard's data flow: separate attributes, no interaction with __wdLastFilters.

let __saLoadGeneration = 0;

async function loadAndPushStaffAdminData(dashboardEl, monthKey) {

    const generation = ++__saLoadGeneration;

    try {

        veloStaffDebug('getStaffAdminData start', { monthKey });

        const data = await getStaffAdminData({ monthKey });

        if (generation !== __saLoadGeneration) return;

        veloStaffDebug('getStaffAdminData ok', {

            monthKey: data?.monthKey,

            employees: (data?.employees || []).length,

        });

        dashboardEl.setAttribute('staff-admin-data', JSON.stringify({ ...data, __fetchedAt: Date.now() }));

    } catch (err) {

        if (generation !== __saLoadGeneration) return;

        veloStaffDebug('getStaffAdminData FAILED', { message: err?.message || String(err) });

        dashboardEl.setAttribute('staff-admin-data', JSON.stringify({ error: true, message: err?.message || String(err), __ts: Date.now() }));

    }

}

function pushStaffAdminActionResult(dashboardEl, result) {

    dashboardEl.setAttribute('staff-admin-action-result', JSON.stringify({ ...result, __ts: Date.now() }));

}

async function handleStaffAdminAction(dashboardEl, type, payload) {

    switch (type) {

    case 'staffAdmin:load':

        await loadAndPushStaffAdminData(dashboardEl, payload?.monthKey);

        return;

    case 'staffAdmin:updateEmployee': {

        const result = await updateEmployeeProfile(payload?.id, payload?.patch || {});

        pushStaffAdminActionResult(dashboardEl, { type: 'updateEmployeeProfile', ...result });

        await loadAndPushStaffAdminData(dashboardEl, payload?.monthKey);

        return;

    }

    case 'staffAdmin:sendNudge': {

        const result = await sendAvailabilityNudge(payload?.roleIds || [], payload?.message || '');

        pushStaffAdminActionResult(dashboardEl, { type: 'sendAvailabilityNudge', ...result });

        return;

    }

    default:

        return;

    }

}

async function handleDashboardAction(dashboardEl, detail) {

    const { type, payload } = detail || {};

    if (!type) return;

    if (typeof type === 'string' && type.startsWith('staffAdmin:')) {

        await handleStaffAdminAction(dashboardEl, type, payload);

        return;

    }

    switch (type) {

    case 'logout':

        try {

            await authentication.logout();

        } catch (err) {

            console.error('[order-managment-dashboard-velo] logout failed:', err?.message || err);

        }

        wixLocation.to(wixLocation.url);

        return;

    case 'refresh':

        __wdLastFilters = payload || {};

        await loadAndPushData(dashboardEl, {

            ...__wdLastFilters,

            refreshOnly: true,

        });

        return;

    case 'searchOrders':

        await runOrderSearch(dashboardEl, payload?.query || '');

        return;

    case 'loadTodayPickups':

        await loadAndPushTodayPickups(dashboardEl);

        return;

    case 'loadPickupQueue':

        __wdPickupQueueLoaded = true;

        await loadAndPushPickupQueue(dashboardEl);

        return;

    case 'loadPromoCouponTags':

        await loadAndPushPromoCouponTags(dashboardEl, payload?.orderIds || [], payload?.requestId);

        return;

    case 'updateSketchState':

        try {

            await updateSketchState(payload.orderId, payload.sketchId, payload.newStatus, {

                expectedUpdatedDate: payload.expectedUpdatedDate || null,

            });

        } catch (err) {

            const message = err?.message || String(err);

            if (message.startsWith('CONFLICT')) {

                console.warn('[order-managment-dashboard-velo] updateSketchState conflict:', message);

                dashboardEl.setAttribute('action-error', JSON.stringify({

                    type: 'updateSketchState',

                    sketchId: payload.sketchId,

                    message: 'הסקיצה השתנתה על ידי מישהו אחר — הנתונים רועננו לגרסה העדכנית.',

                    __ts: Date.now(),

                }));

            } else {

                throw err;

            }

        }

        break;

    case 'deleteSketchImage':

        await deleteSketchImage(payload.orderId, payload.sketchId);

        break;

    case 'replaceSketchImage':

        try {

            await replaceSketchImage(payload.orderId, payload.sketchId, payload.imageBase64, payload.frameType, {

                expectedUpdatedDate: payload.expectedUpdatedDate || null,

            });

        } catch (err) {

            console.error('[order-managment-dashboard-velo] replaceSketchImage failed:', err?.message || err);

            dashboardEl.setAttribute('action-error', JSON.stringify({

                type: 'replaceSketchImage',

                sketchId: payload.sketchId,

                message: String(err?.message || err).startsWith('CONFLICT')
                    ? 'הסקיצה השתנתה על ידי מישהו אחר — הנתונים רועננו, נסו שוב.'
                    : `העלאת הסקיצה נכשלה: ${err?.message || err}`,

                __ts: Date.now(),

            }));

        }

        break;

    case 'updateSketchSize':

        try {

            await updateSketchSize(payload.orderId, payload.sketchId, payload.size, payload.note, {

                expectedUpdatedDate: payload.expectedUpdatedDate || null,

            });

        } catch (err) {

            const message = String(err?.message || err);

            dashboardEl.setAttribute('action-error', JSON.stringify({

                type: 'updateSketchSize',

                sketchId: payload.sketchId,

                message: message.startsWith('CONFLICT')
                    ? 'הסקיצה השתנתה על ידי מישהו אחר — הנתונים רועננו, נסו שוב.'
                    : `עדכון גודל הסקיצה נכשל: ${message.replace(/^[A-Z_]+:/, '')}`,

                __ts: Date.now(),

            }));

        }

        break;

    case 'updateSketchFrameType':

        try {

            await updateSketchFrameType(payload.orderId, payload.sketchId, payload.frameType, {

                expectedUpdatedDate: payload.expectedUpdatedDate || null,

            });

        } catch (err) {

            console.error('[order-managment-dashboard-velo] updateSketchFrameType failed:', err?.message || err);

            dashboardEl.setAttribute('action-error', JSON.stringify({

                type: 'updateSketchFrameType',

                sketchId: payload.sketchId,

                message: String(err?.message || err).startsWith('CONFLICT')
                    ? 'הסקיצה השתנתה על ידי מישהו אחר — הנתונים רועננו, נסו שוב.'
                    : `עדכון הצורה נכשל: ${err?.message || err}`,

                __ts: Date.now(),

            }));

        }

        break;

    case 'setSketchUploadOverride':

        try {

            await setSketchUploadOverride(payload.orderId, payload.untilIso || null, {

                allowReadyEdit: typeof payload.allowReadyEdit === 'boolean' ? payload.allowReadyEdit : undefined,

            });

        } catch (err) {

            const message = String(err?.message || err);

            dashboardEl.setAttribute('action-error', JSON.stringify({

                type: 'setSketchUploadOverride',

                orderId: payload.orderId,

                message: `עדכון חלון העלאת הסקיצות נכשל: ${message.replace(/^INVALID_DATE:?/, '') || 'תאריך לא תקין'}`,

                __ts: Date.now(),

            }));

        }

        break;

    case 'updateOrderInternalNotes':

        await updateOrderInternalNotes(payload.orderId, payload.text);

        break;

    case 'sendWhatsApp':

        if (payload.template === 'admin_otp_new1') {

            await initiateAdminOtp(payload.orderId, payload.phone);

        } else {

            await sendDashboardWhatsApp(payload.orderId, payload.phone, { template: payload.template });

        }

        break;

    case 'sendQuoteSketchLink':

        try {

            await sendQuoteSketchLinkFromDashboard(payload.orderId);

        } catch (err) {

            dashboardEl.setAttribute('action-error', JSON.stringify({

                type: 'sendQuoteSketchLink',

                orderId: payload.orderId,

                message: `שליחת הקישור נכשלה: ${String(err?.message || err).replace(/^[A-Z_]+:\s*/, '')}`,

                __ts: Date.now(),

            }));

        }

        break;

    case 'resendPromoCoupon':

        await resendPromoCoupon(payload.orderId);

        break;

    case 'cancelPromoCouponNoShow':

        await cancelPromoCouponNoShow(payload.orderId);

        break;

    case 'cancelRescheduleRequest':

        await cancelRescheduleRequest(payload.orderId);

        break;

    case 'approveRescheduleRequest':

        await approveRescheduleRequest(payload.orderId, payload.manualActionConfirmed);

        break;

    case 'rejectRescheduleRequest':

        await rejectRescheduleRequest(payload.orderId, payload.reason);

        break;

    case 'reprintCheckinReceipts':

        try {

            await reprintCheckinReceipts(payload.orderId);

        } catch (err) {

            console.error('[order-managment-dashboard-velo] reprintCheckinReceipts failed:', err?.message || err);

            dashboardEl.setAttribute('action-error', JSON.stringify({

                type: 'reprintCheckinReceipts',

                orderId: payload.orderId,

                message: err?.message || String(err),

                __ts: Date.now(),

            }));

        }

        break;

    case 'markReadyForPickup':

        try {

            await markReadyForPickup(payload.orderId, payload.items, {

                organizerPhone: payload.organizerPhone,

                organizerName: payload.organizerName,

            });

        } catch (err) {

            reportPickupActionError(dashboardEl, 'markReadyForPickup', payload, err);

            return;

        }

        if (__wdPickupQueueLoaded) loadAndPushPickupQueue(dashboardEl).catch(() => {});

        break;

    case 'markItemsCollected':

        try {

            await markItemsCollected(payload.orderId, payload.items, {

                confirmedNotReady: !!payload.confirmedNotReady,

            });

        } catch (err) {

            reportPickupActionError(dashboardEl, 'markItemsCollected', payload, err);

            return;

        }

        if (__wdPickupQueueLoaded) loadAndPushPickupQueue(dashboardEl).catch(() => {});

        break;

    case 'uploadCeramicPhoto':

        try {

            await uploadCeramicPhotoFromDashboard(payload.orderId, payload.itemKey, payload.imageBase64);

        } catch (err) {

            reportCeramicPhotoError(dashboardEl, 'uploadCeramicPhoto', err);

            return;

        }

        break;

    case 'addCeramicPiece':

        try {

            await addCeramicPieceFromDashboard(payload.orderId);

        } catch (err) {

            reportCeramicPhotoError(dashboardEl, 'addCeramicPiece', err);

            return;

        }

        break;

    case 'resetCollectedItems':

        try {

            await resetCollectedItems(payload.orderId, payload.items);

        } catch (err) {

            reportPickupActionError(dashboardEl, 'resetCollectedItems', payload, err);

            return;

        }

        if (__wdPickupQueueLoaded) loadAndPushPickupQueue(dashboardEl).catch(() => {});

        break;

    case 'saveTemplate':

        await saveTemplate(payload);

        break;

    case 'deleteTemplate':

        await deleteTemplate(payload.id);

        break;

    case 'debugOrderMatch':

        try {

            const report = await debugOrderMatch(payload?.orderId);

            dashboardEl.setAttribute('order-debug', JSON.stringify({

                ...report,

                __ts: Date.now(),

            }));

        } catch (err) {

            console.error('[order-managment-dashboard-velo] debugOrderMatch failed:', err?.message || err);

            dashboardEl.setAttribute('order-debug', JSON.stringify({

                ok: false,

                orderId: payload?.orderId || null,

                error: err?.message || String(err),

                diagnosis: [{ code: 'error', text: err?.message || String(err) }],

                __ts: Date.now(),

            }));

        }

        return;

    case 'getSketchDownloadUrl':

        try {

            const downloadUrl = await getSketchDownloadUrl(payload.fileUrl, {

                sketchId: payload.sketchId || null,

                downloadedFileName: payload.downloadedFileName || null,

                expirationTime: payload.expirationTime,

            });

            dashboardEl.setAttribute('sketch-download', JSON.stringify({

                requestId: payload.requestId || null,

                url: downloadUrl,

                __ts: Date.now(),

            }));

        } catch (err) {

            console.error('[order-managment-dashboard-velo] getSketchDownloadUrl failed:', err?.message || err);

            dashboardEl.setAttribute('sketch-download', JSON.stringify({

                requestId: payload.requestId || null,

                error: err?.message || String(err),

                __ts: Date.now(),

            }));

        }

        return;

    default:

        console.warn('[order-managment-dashboard-velo] Unknown dashboard-action type:', type);

        return;

    }

    await loadAndPushData(dashboardEl, __wdLastFilters);

}

// --- Pickup ("מוכן לאיסוף" / "פריט נאסף") error reporting -----------------

// pickupService throws plain Error objects with a `CODE:message` convention
// (see pickupService.web.js). NOT_READY_CONFIRMATION_REQUIRED needs a
// dedicated confirm-style popup (not a plain alert) — the CE inspects
// `code`/`items`/`orderId` on the action-error payload to render it and,
// if the user confirms, retries the same action with confirmedNotReady:true.

function parsePickupError(err) {

    const raw = err?.message || String(err);

    const sepIndex = raw.indexOf(':');

    if (sepIndex === -1) return { code: 'GENERIC', message: raw };

    const code = raw.slice(0, sepIndex);

    const rest = raw.slice(sepIndex + 1);

    if (code === 'NOT_READY_CONFIRMATION_REQUIRED') {

        return { code, message: `הפריטים הבאים לא סומנו כ"מוכן לאיסוף" קודם: ${rest}. להמשיך ולסמן כנאסף בכל זאת?` };

    }

    if (code === 'WORKSHOP_NOT_ENDED') {

        return { code, message: rest || 'לא ניתן לסמן פריט כמוכן לאיסוף לפני שהסדנה הסתיימה.' };

    }

    return { code: 'GENERIC', message: raw };

}

function reportCeramicPhotoError(dashboardEl, actionType, err) {

    const raw = err?.message || String(err);

    const sep = raw.indexOf(':');

    const rest = sep === -1 ? raw : raw.slice(sep + 1).trim();

    const message = /[\u0590-\u05FF]/.test(rest) ? rest : `העלאת תמונת הקרמיקה נכשלה: ${raw}`;

    console.error(`[order-managment-dashboard-velo] ${actionType} failed:`, raw);

    dashboardEl.setAttribute('action-error', JSON.stringify({

        type: actionType,

        message,

        __ts: Date.now(),

    }));

}

function reportPickupActionError(dashboardEl, actionType, payload, err) {

    const { code, message } = parsePickupError(err);

    console.error(`[order-managment-dashboard-velo] ${actionType} failed:`, message);

    dashboardEl.setAttribute('action-error', JSON.stringify({

        type: actionType,

        code,

        message,

        orderId: payload?.orderId || null,

        items: payload?.items || null,

        __ts: Date.now(),

    }));

}