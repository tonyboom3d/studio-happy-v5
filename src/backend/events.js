import wixData from 'wix-data';
import { staffMembers, bookings } from '@wix/bookings';
import { importCalendarBookingFromEvent, syncCalendarBookingFromEvent } from 'backend/calendarBookingImport.js';
import { reconcileEcomOrder } from 'backend/orderReconciliation.js';
import { reconcileAddOnEcomOrder, getAddOnOrderByCheckoutId, getAddOnOrderByEcomOrderId } from 'backend/studioUpsell/reconcile.js';
import { submissions } from '@wix/forms';
import { questionEntry } from '@wix/faq';
import { handleCompanyEventSubmission } from 'backend/companyEventLeads.js';
import { handleQuoteLeadSubmission } from 'backend/quoteLeadsSync.js';
import { isQuotePayment, isQuoteOrder, handleQuotePaymentUpdate } from 'backend/quotePayments.js';
import { syncFaqQuestionSaved, syncFaqQuestionDeleted } from 'backend/faqKnowledge.js';

const SA = { suppressAuth: true, suppressHooks: true };

/**
 * Dashboard_Roles staff sync — basic implementation (per PRD phase 1 scope):
 * new staff members are upserted with a default 'Employee' role and removed
 * when their staff member record is deleted. Full permission enforcement
 * (mapping specific dashboard capabilities per role) is deferred to a later
 * phase — this only keeps the roles collection in sync with Bookings staff.
 *
 * The link to Bookings/Staff is the `connectedStaff` Reference field.
 * The link to the site member is `userId` Reference → privateMembersData.
 */
async function upsertDashboardRole(staffMemberId) {
    if (!staffMemberId) return;
    const existing = await wixData.query('Dashboard_Roles').eq('connectedStaff', staffMemberId).find(SA);
    if (existing.items.length) {
        await patchRoleProfileDefaults(existing.items[0], staffMemberId);
        return;
    }

    let displayName = 'עובד/ת';
    try {
        const staff = await wixData.get('Bookings/Staff', staffMemberId, SA);
        if (staff?.name) displayName = staff.name;
    } catch (_) { /* keep fallback */ }

    await wixData.insert('Dashboard_Roles', {
        connectedStaff: staffMemberId,
        userEmail: null,
        userId: null,
        roleType: 'Employee',
        displayName,
        active: true,
        isTrainee: false,
        viewDashboard: true,
        viewAllStaffWorkshops: true,
        editSketchStatus: true,
        rejectSketchStatus: true,
        deleteSketchImage: true,
        editOrderNotes: true,
        sendWhatsApp: true,
        manageTemplates: true,
        manageRoles: false,
        submitAvailability: true,
        viewTeamSchedule: false,
        manageEmployeeSystem: false,
        manageScheduling: false,
        manageEmployees: false,
        editTimeEntries: false,
        manageRates: false,
        manageRules: false,
    }, SA);
    // console.log(`[events] Dashboard_Roles: created default role for staff ${staffMemberId}`);
}

/** Patches scheduling profile defaults on legacy Dashboard_Roles rows. */
async function patchRoleProfileDefaults(roleRow, staffMemberId) {
    const needsName = !roleRow.displayName;
    const needsActive = roleRow.active === undefined || roleRow.active === null;
    if (!needsName && !needsActive) return;

    const patch = { ...roleRow };
    if (needsActive) patch.active = true;
    if (needsName) {
        let displayName = 'עובד/ת';
        try {
            const staff = await wixData.get('Bookings/Staff', staffMemberId, SA);
            if (staff?.name) displayName = staff.name;
        } catch (_) { /* keep fallback */ }
        patch.displayName = displayName;
    }
    await wixData.update('Dashboard_Roles', patch, SA);
}

async function removeDashboardRole(staffMemberId) {
    if (!staffMemberId) return;
    const existing = await wixData.query('Dashboard_Roles').eq('connectedStaff', staffMemberId).find(SA);
    for (const item of existing.items) {
        // Deactivate instead of delete — preserves availability history linked by employeeId.
        await wixData.update('Dashboard_Roles', { ...item, active: false }, SA);
    }
    if (existing.items.length) {
        // console.log(`[events] Dashboard_Roles: deactivated role(s) for staff ${staffMemberId}`);
    }
}

submissions.onSubmissionCreated((event) => {
    handleCompanyEventSubmission(event).catch((err) => {
        console.error('[events] company event lead failed:', err?.message || err);
    });
});

/** Quote leads: Wix Forms event (birthday + event forms only; source detected from entity.formId). */
export function wixForms_onSubmissionCreated(event) {
    return handleQuoteLeadSubmission(event).catch((err) => {
        console.error('[events] quote lead sync failed:', err?.message || err);
    });
}

staffMembers.onStaffMemberCreated((event) => {
    upsertDashboardRole(event?.entity?._id).catch(err => {
        console.error('[events] onStaffMemberCreated error:', err?.message || err);
    });
});

// onStaffMemberFullyCreated fires after connection/photo setup completes —
// upsertDashboardRole is a no-op if the row from onStaffMemberCreated
// already exists, so this is just a safety net for staff created via flows
// that skip the "created" event.
staffMembers.onStaffMemberFullyCreated((event) => {
    upsertDashboardRole(event?.data?.staffMember?._id).catch(err => {
        console.error('[events] onStaffMemberFullyCreated error:', err?.message || err);
    });
});

staffMembers.onStaffMemberDeleted((event) => {
    removeDashboardRole(event?.entity?._id).catch(err => {
        console.error('[events] onStaffMemberDeleted error:', err?.message || err);
    });
});

questionEntry.onQuestionEntryCreated((event) => {
    syncFaqQuestionSaved(event).catch((err) => {
        console.error('[events] FAQ created sync failed:', err?.message || err);
    });
});

questionEntry.onQuestionEntryUpdated((event) => {
    syncFaqQuestionSaved(event).catch((err) => {
        console.error('[events] FAQ updated sync failed:', err?.message || err);
    });
});

questionEntry.onQuestionEntryDeleted((event) => {
    syncFaqQuestionDeleted(event).catch((err) => {
        console.error('[events] FAQ deleted sync failed:', err?.message || err);
    });
});

/**
 * Wix Pay backend event — fires when a payment status changes.
 *
 * This is the secure, authoritative server-side confirmation that a payment
 * has been processed. We rely on this (NOT the client-side promise from
 * wixPay.startPayment()) to mark an upgrade as paid/failed, because the
 * client promise is unreliable if the user closes the window early.
 *
 * - Successful/Charged -> upgradePaymentStatus = 'paid' (90x90 choice kept)
 * - Declined/Refunded  -> upgradePaymentStatus = 'failed' (size reverted to 60x60)
 */
function handleSketchUpgradePayment(event) {
    const { payment } = event;
    if (!payment?.id) return;

    const status = payment.status;
    if (status !== 'Successful' && status !== 'Charged' && status !== 'Refunded' && status !== 'Declined') return;

    return wixData.query('SketchSelections')
        .eq('upgradePaymentId', payment.id)
        .find(SA)
        .then(result => {
            if (!result.items.length) return;

            const isPaid = status === 'Successful' || status === 'Charged';

            const updates = result.items.map(sel => {
                // Never downgrade an already-confirmed paid record from a stray event.
                if (sel.upgradePaymentStatus === 'paid' && !isPaid) {
                    return Promise.resolve(sel);
                }
                const patch = { ...sel };
                if (isPaid) {
                    patch.upgradePaymentStatus = 'paid';
                    patch.canvasSize = '90x90';
                    patch.requestedCanvasSize = null;
                } else {
                    patch.upgradePaymentStatus = 'failed';
                    patch.requestedCanvasSize = null;
                    patch.upgradePaymentRequestedAt = null;
                    patch.canvasSize = '60x60';
                    patch.previousCanvasSize = sel.previousCanvasSize || '60x60';
                }
                return wixData.update('SketchSelections', patch, SA);
            });

            return Promise.all(updates);
        })
        .then(() => {
            // console.log(`[events] wixPay_onPaymentUpdate: paymentId=${payment.id}, status=${status} — resolved`);
        })
        .catch(err => {
            console.error('[events] wixPay_onPaymentUpdate error:', err?.message || err);
        });
}

/**
 * Quote payments are routed first (item-name prefix, or an indexed QuotePayments lookup when
 * the event carries no items). Everything else runs the unchanged SketchSelections logic.
 */
export async function wixPay_onPaymentUpdate(event) {
    const payment = event?.payment;
    if (payment?.id) {
        try {
            if (await handleQuotePaymentUpdate(payment)) return;
        } catch (err) {
            console.error('[events] quote payment handling failed:', err?.message || err);
            if (isQuotePayment(payment)) return;
        }
    }
    return handleSketchUpgradePayment(event);
}

/**
 * Wix Bookings cancellation/reschedule sync.
 *
 * Both events fire whenever a booking is cancelled or moved to a different
 * slot — regardless of whether it was the customer or a dashboard admin who
 * triggered it via the Wix Bookings calendar. We use them to keep the
 * WorkshopOrders/WorkshopParticipants/SketchSelections CMS records (and the
 * order-management dashboard, which reads from them) in sync with Bookings,
 * since those records aren't otherwise notified of admin-side changes made
 * directly in Bookings rather than through our own booking flow.
 *
 * Handling is strictly per-booking: each booking that is cancelled/rescheduled
 * fires its own event, so a whole-session cancellation just means N events —
 * there's no separate "workshop cancelled" signal to detect.
 *
 * Booking created/confirmed: a booking added on the Wix Bookings calendar
 * has no WorkshopOrders row. Import it (contact, participants, payment,
 * assigned staff) so it appears on the order-management dashboard.
 */

function handleCalendarBookingEvent(event) {
    return importCalendarBookingFromEvent(event).catch((err) => {
        console.error('[events] calendar booking import failed:', err?.message || err);
    });
}

function handleCalendarBookingSync(event, options) {
    return syncCalendarBookingFromEvent(event, options).catch((err) => {
        console.error('[events] calendar booking sync failed:', err?.message || err);
    });
}

bookings.onBookingCreated((event) => handleCalendarBookingEvent(event));
bookings.onBookingConfirmed((event) => handleCalendarBookingEvent(event));
bookings.onBookingUpdated((event) => handleCalendarBookingSync(event));
bookings.onBookingRescheduled((event) => handleCalendarBookingSync(event));
bookings.onBookingCanceled((event) => handleCalendarBookingSync(event, { status: 'CANCELED' }));
bookings.onBookingNumberOfParticipantsUpdated((event) => handleCalendarBookingSync(event));

export function wixBookings_onBookingCreated(event) {
    return handleCalendarBookingEvent(event);
}

export function wixBookingsV2_onBookingCreated(event) {
    return handleCalendarBookingEvent(event);
}

export function wixBookings_onBookingConfirmed(event) {
    return handleCalendarBookingEvent(event);
}

export function wixBookings_onBookingNumberOfParticipantsUpdated(event) {
    return handleCalendarBookingSync(event);
}

export function wixBookingsV2_onBookingNumberOfParticipantsUpdated(event) {
    return handleCalendarBookingSync(event);
}

export function wixBookingsV2_onBookingDeclined(event) {
    return handleCalendarBookingSync(event, { status: 'DECLINED' });
}

export function wixBookings_onBookingDeclined(event) {
    return handleCalendarBookingSync(event, { status: 'DECLINED' });
}

/**
 * Fired when a booking is cancelled in Wix Bookings — whether by the customer
 * or by a dashboard admin/staff member managing the Bookings calendar directly.
 * Marks the matching WorkshopOrder (and its participants/sketches) as
 * cancelled, so the order-management dashboard can grey it out / filter it.
 */
export function wixBookingsV2_onBookingCanceled(event) {
    return handleCalendarBookingSync(event, { status: 'CANCELED' });
}

export function wixBookings_onBookingCanceled(event) {
    return handleCalendarBookingSync(event, { status: 'CANCELED' });
}

/**
 * Fired when a booking is rescheduled (date/time/slot change) in Wix Bookings —
 * typically a dashboard admin moving a booking to a different workshop
 * session. Updates the matching WorkshopOrder's schedule fields so the order
 * follows the booking to its new session on the dashboard, and recomputes the
 * sketch-editing deadline against the new workshop date.
 */
export function wixBookings_onBookingRescheduled(event) {
    return handleCalendarBookingSync(event);
}

export function wixBookingsV2_onBookingRescheduled(event) {
    return handleCalendarBookingSync(event);
}

/**
 * Wix eCommerce backend event — fires server-side the instant an order's
 * payment status changes, completely independent of the customer's browser.
 * This is the authoritative, backend-first trigger for writing paid status +
 * buyer details + cup selections onto WorkshopOrders (see
 * orderReconciliation.js) — it guarantees the data is captured even if the
 * customer refreshes, loses connection, or closes the tab right after
 * paying, before the Thank You page ever runs.
 *
 * This fires for EVERY completed eCom order on the site, not just workshop
 * orders — reconcileEcomOrder() simply finds no match and no-ops for
 * anything else, which is expected and not logged as an error.
 *
 * Also runs reconcileAddOnEcomOrder() for the QR in-person add-on upsell
 * system (see backend/studioUpsell/reconcile.js) — this is the authoritative
 * trigger that marks a StudioAddOnOrders row paid, generates the staff
 * confirmation code, and enqueues the print job.
 *
 * IMPORTANT — isolation from the studio add-on system: reconcileEcomOrder()
 * has a last-resort "buyerInfo" fallback (matches by organizerPhone on a
 * WorkshopOrder that has no ecomOrderId yet — see orderReconciliation.js).
 * A studio add-on checkout (QR kiosk) creates its OWN, unrelated @wix/ecom
 * order tagged with the same customer phone. Without the guard below, that
 * add-on order paying could wrongly match a customer's unrelated *pending*
 * WorkshopOrder by phone and mark it "paid" using the add-on's (much
 * smaller) total — corrupting a real workshop booking. So: detect studio
 * add-on orders FIRST via their own checkoutId/ecomOrderId, and skip the
 * workshop reconciler entirely for those — the two systems never compete
 * over the same ecom order.
 */
export async function wixEcom_onOrderPaymentStatusUpdated(event) {
    const order = event?.data?.order;
    if (!order?._id) {
        console.warn('[events] wixEcom_onOrderPaymentStatusUpdated: no order on event, skipping.');
        return;
    }
    if (isQuoteOrder(order)) return; // quote payments never reconcile as workshop/add-on orders

    let isStudioAddOnOrder = false;
    try {
        const [byCheckoutId, byEcomOrderId] = await Promise.all([
            order.checkoutId ? getAddOnOrderByCheckoutId(order.checkoutId) : null,
            getAddOnOrderByEcomOrderId(order._id),
        ]);
        isStudioAddOnOrder = !!(byCheckoutId || byEcomOrderId);
    } catch (err) {
        console.error('[events] wixEcom_onOrderPaymentStatusUpdated: studio add-on lookup error:', err?.message || err);
    }

    const workshopOrderReconcile = isStudioAddOnOrder
        ? Promise.resolve()
        : reconcileEcomOrder(order)
            .then((result) => {
                if (result.reconciled) {
                    // console.log(`[events] wixEcom_onOrderPaymentStatusUpdated: reconciled WorkshopOrder ${result.workshopOrder?._id} from ecomOrder ${order._id} (matchedBy=${result.matchedBy}).`);
                } else if (result.reason && result.reason !== 'not_paid' && result.reason !== 'no_match') {
                    // console.log(`[events] wixEcom_onOrderPaymentStatusUpdated: ecomOrder ${order._id} — ${result.reason}.`);
                }
            })
            .catch((err) => {
                console.error('[events] wixEcom_onOrderPaymentStatusUpdated error:', err?.message || err);
            });

    const addOnOrderReconcile = reconcileAddOnEcomOrder(order)
        .then((result) => {
            if (result.reconciled) {
                // console.log(`[events] wixEcom_onOrderPaymentStatusUpdated: reconciled StudioAddOnOrder ${result.addOnOrder?._id} from ecomOrder ${order._id}.`);
            }
        })
        .catch((err) => {
            console.error('[events] wixEcom_onOrderPaymentStatusUpdated (studioUpsell) error:', err?.message || err);
        });

    return Promise.all([workshopOrderReconcile, addOnOrderReconcile]);
}
