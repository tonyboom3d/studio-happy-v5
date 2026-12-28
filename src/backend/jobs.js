import wixData from 'wix-data';
import { fetchCashierStatuses } from 'backend/upgradePaymentSync.js';
import { toDateKey } from 'backend/availabilityRules.js';
import { runScheduling, processOfferEscalation } from 'backend/schedulingEngine.js';
import { processDeadlineReminders, processConfirmations } from 'backend/shiftConfirmations.js';
import { processCustomerWorkshopReminders } from 'backend/workshopReminders.js';
import { fetchEcomOrderByCheckoutId, reconcileEcomOrder } from 'backend/orderReconciliation.js';
import { ensureHolidaysSynced } from 'backend/holidayService.js';
import { flushOutbox } from 'backend/notificationOutbox.js';
import { retryPendingPrintJobs } from 'backend/studioUpsell/printDispatch.js';
import { retryUnsentPromoCoupons } from 'backend/promoSendDispatch.js';
import { deleteConversation } from 'backend/openaiService.jsw';
import { processPickupStaffNotifications } from 'backend/pickupScheduling.js';
import { processCeramicPhotoNotifications } from 'backend/ceramicPhotos/ceramicPhotoNotify.js';
import { processCheckinReminders } from 'backend/checkin/checkinReminders.js';
import { reconcileManualPaymentLinkOrder } from 'backend/manualOrders.js';
import { processQuotePaymentReminders } from 'backend/quotePaymentReminders.js';
import { fillMissingFutureOrders } from 'backend/futureOrdersCheck.js';

const SA = { suppressAuth: true, suppressHooks: true };

const SCHEDULING_HORIZON_DAYS = 60;
const TIME_ENTRY_MAX_OPEN_HOURS = 12;
const STUCK_ORDER_MIN_AGE_MS = 20 * 60 * 1000; // 20 minutes
const STUCK_ORDER_ABANDONED_AGE_MS = 24 * 60 * 60 * 1000; // 24 hours

/**
 * Scheduled job (hourly, jobs.config): keeps the scheduling pipeline moving —
 * 1) expires 1h-old waiting-list offers and escalates FIFO to the next
 *    standby employee (open call + manager WhatsApp when queue is exhausted),
 * 2) re-runs the auto-scheduling engine over the coming horizon so new paid
 *    orders (higher required-instructor counts) trigger assignments/offers.
 */
export async function processSchedulingHourly() {
    const batchOpts = { batchNotify: true };
    const escalation = await processOfferEscalation(new Date(), batchOpts).catch(err => {
        console.error('[jobs] processOfferEscalation failed:', err?.message || err);
        return { expired: 0, escalated: 0 };
    });

    const now = new Date();
    const fromKey = toDateKey(now);
    const toKey = toDateKey(new Date(now.getTime() + SCHEDULING_HORIZON_DAYS * 86400000));
    const engine = await runScheduling(fromKey, toKey, batchOpts).catch(err => {
        console.error('[jobs] runScheduling failed:', err?.message || err);
        return { assigned: 0, offers: 0, openCalls: 0 };
    });

    const outbox = await flushOutbox({ force: true }).catch(err => {
        console.error('[jobs] flushOutbox failed:', err?.message || err);
        return { sent: 0, merged: 0, skipped: 0 };
    });

    // console.log('[jobs] processSchedulingHourly:', JSON.stringify({ escalation, engine, outbox }));
    return { escalation, engine, outbox };
}

/**
 * Scheduled job (hourly, jobs.config) — Modules D+E:
 * 1) availability-deadline WhatsApp reminders (fires only at the configured
 *    Israel hour on the configured days before the deadline),
 * 2) 2-stage pre-workshop confirmation loop + escalation to managers,
 * 3) customer-facing pre-workshop reminder (~48h before) for paid
 *    tufting/candles/ceramics orders,
 * 4) auto-close time entries whose clock-out was forgotten (>12h open),
 * 5) notification outbox flush — safety net for any queued messages that
 *    weren't force-flushed inline by the action that created them (e.g.
 *    rate-limited/deferred-past-quiet-hours rows from earlier in the hour).
 */
export async function processAlertsHourly() {
    const holidays = await ensureHolidaysSynced().catch(err => {
        console.error('[jobs] ensureHolidaysSynced failed:', err?.message || err);
        return { synced: [] };
    });

    const reminders = await processDeadlineReminders().catch(err => {
        console.error('[jobs] processDeadlineReminders failed:', err?.message || err);
        return { sent: 0 };
    });

    const confirmations = await processConfirmations().catch(err => {
        console.error('[jobs] processConfirmations failed:', err?.message || err);
        return { stage1: 0, stage2: 0, escalated: 0 };
    });

    const customerWorkshopReminders = await processCustomerWorkshopReminders().catch(err => {
        console.error('[jobs] processCustomerWorkshopReminders failed:', err?.message || err);
        return { sent: 0, skipped: 0, scanned: 0 };
    });

    const staleEntries = await autoCloseStaleTimeEntries().catch(err => {
        console.error('[jobs] autoCloseStaleTimeEntries failed:', err?.message || err);
        return { closed: 0 };
    });

    const outbox = await flushOutbox().catch(err => {
        console.error('[jobs] flushOutbox failed:', err?.message || err);
        return { sent: 0, merged: 0, skipped: 0 };
    });

    const promoRetries = await retryUnsentPromoCoupons().catch(err => {
        console.error('[jobs] retryUnsentPromoCoupons failed:', err?.message || err);
        return { retried: 0, sent: 0 };
    });

    // "תיאום איסוף" — notifies staff once the scheduled pickup workshop is about to start.
    const pickupStaffNotifications = await processPickupStaffNotifications(new Date()).catch(err => {
        console.error('[jobs] processPickupStaffNotifications failed:', err?.message || err);
        return { scanned: 0, sent: 0, skipped: 0, failed: 0 };
    });

    // Ceramics workshop start — WhatsApps the instructor the piece-photo page link.
    const ceramicPhotoNotifications = await processCeramicPhotoNotifications(new Date()).catch(err => {
        console.error('[jobs] processCeramicPhotoNotifications failed:', err?.message || err);
        return { scanned: 0, sent: 0, failed: 0 };
    });

    // console.log('[jobs] processAlertsHourly:', JSON.stringify({ holidays, reminders, confirmations, customerWorkshopReminders, staleEntries, outbox, promoRetries, pickupStaffNotifications }));
    return { holidays, reminders, confirmations, customerWorkshopReminders, staleEntries, outbox, promoRetries, pickupStaffNotifications, ceramicPhotoNotifications };
}

/** Closes TimeEntries left open longer than TIME_ENTRY_MAX_OPEN_HOURS. */
async function autoCloseStaleTimeEntries() {
    const cutoff = new Date(Date.now() - TIME_ENTRY_MAX_OPEN_HOURS * 3600000);
    const result = await wixData.query('TimeEntries')
        .isEmpty('endTime')
        .lt('startTime', cutoff)
        .limit(200).find(SA).catch(() => ({ items: [] }));

    let closed = 0;
    for (const entry of (result.items || [])) {
        const end = new Date(new Date(entry.startTime).getTime() + TIME_ENTRY_MAX_OPEN_HOURS * 3600000);
        const hours = Math.round(((end.getTime() - new Date(entry.startTime).getTime()) / 3600000) * 100) / 100;
        await wixData.update('TimeEntries', {
            ...entry,
            endTime: end,
            hours,
            notes: `${entry.notes ? entry.notes + ' | ' : ''}נסגר אוטומטית (שכחת יציאה)`,
        }, SA);
        closed++;
    }
    // if (closed) console.log(`[jobs] autoCloseStaleTimeEntries: closed ${closed}`);
    return { closed };
}

function buildFailedUpgradeFields(sel) {
    return {
        upgradePaymentStatus: 'failed',
        requestedCanvasSize: null,
        upgradePaymentRequestedAt: null,
        canvasSize: '60x60',
        previousCanvasSize: sel.previousCanvasSize || '60x60',
    };
}

/**
 * Scheduled job (configured in jobs.config to run hourly).
 *
 * Finds 90cm upgrade records still stuck in 'pending-payment-approval' more
 * than an hour after the charge attempt. A paid cashier transaction is marked
 * paid; a still-open one is left alone; anything else is marked failed.
 *
 * This is the safety net in case the Wix Pay backend event (onPaymentUpdate)
 * never arrives (e.g. user abandoned the payment window).
 */
export async function expireStuckUpgradePayments() {
    const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000);

    const result = await wixData.query('SketchSelections')
        .eq('upgradePaymentStatus', 'pending-payment-approval')
        .lt('upgradePaymentRequestedAt', oneHourAgo)
        .find(SA);

    let cashier = new Map();
    if (result.items.length) {
        try {
            const oldest = Math.min(...result.items.map(s => new Date(s.upgradePaymentRequestedAt).getTime()));
            cashier = await fetchCashierStatuses(oldest);
        } catch (e) {
            console.error('[jobs] cashier lookup failed:', e?.message || e);
        }
    }

    let reverted = 0;
    for (const sel of result.items) {
        const cs = cashier.get(sel.upgradePaymentId);
        if (cs === 'paid') {
            await wixData.update('SketchSelections', {
                ...sel,
                upgradePaymentStatus: 'paid',
                canvasSize: '90x90',
                requestedCanvasSize: null,
            }, SA);
            continue;
        }
        if (cs === 'pending') continue;
        await wixData.update('SketchSelections', {
            ...sel,
            ...buildFailedUpgradeFields(sel),
        }, SA);
        reverted++;
    }

    if (reverted) {
        // console.log(`[jobs] expireStuckUpgradePayments: reverted ${reverted} stuck upgrade(s) to 60x60`);
    }
    return { reverted };
}

/**
 * Scheduled job (hourly via jobs.config — Wix jobs minimum interval is 1h)
 * — safety net for the backend-first WorkshopOrders reconciliation
 * (see orderReconciliation.js).
 *
 * The wixEcom_onOrderPaymentStatusUpdated event (events.js) is the
 * authoritative, immediate trigger for writing paid status + buyer details
 * + cups onto WorkshopOrders. This job exists purely to catch the rare case
 * where that event was missed or failed (e.g. a transient error): it
 * re-checks orders stuck in 'pending_payment'/'checkout_created' for more
 * than STUCK_ORDER_MIN_AGE_MS, looks up the matching eCom order by
 * checkoutId, and reconciles it if paid — or marks it 'abandoned' after
 * STUCK_ORDER_ABANDONED_AGE_MS so genuinely dropped checkouts don't linger
 * forever as "pending" on the order-management dashboard.
 */
export async function reconcileStuckWorkshopOrders() {
    const cutoff = new Date(Date.now() - STUCK_ORDER_MIN_AGE_MS);
    const abandonedCutoff = new Date(Date.now() - STUCK_ORDER_ABANDONED_AGE_MS);

    const stuck = await wixData.query('WorkshopOrders')
        .hasSome('status', ['pending_payment', 'checkout_created'])
        .lt('_createdDate', cutoff)
        .limit(200)
        .find(SA)
        .catch((err) => {
            console.error('[jobs] reconcileStuckWorkshopOrders query failed:', err?.message || err);
            return { items: [] };
        });

    let reconciled = 0;
    let abandoned = 0;
    let stillPending = 0;

    for (const order of stuck.items || []) {
        if (!order.checkoutId) {
            if (order.paymentLinkId) {
                const activated = await reconcileManualPaymentLinkOrder(order);
                if (activated) {
                    reconciled++;
                    continue;
                }
            }
            stillPending++;
            continue;
        }

        const ecomOrder = await fetchEcomOrderByCheckoutId(order.checkoutId).catch((err) => {
            console.warn('[jobs] reconcileStuckWorkshopOrders: lookup failed for order', order._id, err?.message);
            return null;
        });

        if (ecomOrder) {
            const result = await reconcileEcomOrder(ecomOrder).catch((err) => {
                console.error('[jobs] reconcileStuckWorkshopOrders: reconcile failed for order', order._id, err?.message);
                return { reconciled: false };
            });
            if (result.reconciled) {
                reconciled++;
                continue;
            }
        }

        if (new Date(order._createdDate) < abandonedCutoff) {
            await wixData.update('WorkshopOrders', { ...order, status: 'abandoned' }, SA).catch((err) => {
                console.error('[jobs] reconcileStuckWorkshopOrders: failed to mark order abandoned', order._id, err?.message);
            });
            abandoned++;
        } else {
            stillPending++;
        }
    }

    if (reconciled || abandoned) {
        // console.log(`[jobs] reconcileStuckWorkshopOrders: reconciled=${reconciled} abandoned=${abandoned} stillPending=${stillPending}`);
    }
    return { reconciled, abandoned, stillPending };
}

/**
 * Scheduled job (hourly via jobs.config — Wix jobs minimum interval is 1h)
 * — safety net for PrintQueue rows whose immediate dispatch (see
 * studioUpsell/printQueue.js enqueuePrintJob) didn't succeed, e.g. the
 * HSPOS broker or printer was temporarily unreachable. See
 * studioUpsell/printDispatch.js for the retry/backoff/give-up logic.
 */
export async function retryPrintQueueHourly() {
    return retryPendingPrintJobs();
}

// AI Assistant for Workshops — cleanup constants (PRD §6).
const CONVERSATION_STALE_HOURS = 72;

/**
 * Scheduled job (hourly via jobs.config) — Task 3 of the AI Assistant PRD.
 * Deletes UserConversations records whose lastActive is older than
 * CONVERSATION_STALE_HOURS, first deleting the matching OpenAI Conversation
 * object so nothing is orphaned on the OpenAI side. Records that never
 * reached lastActive (e.g. rate-limit-only or guardrail-only contacts) are
 * cleaned up too, keyed off _createdDate as a fallback.
 */
/**
 * Self check-in reminder — 3 identical functions at :00/:20/:40 (see
 * jobs.config). Wix's native job scheduler has a 1-hour minimum interval
 * per function, but the reminder window (checkin/checkinReminders.js) is
 * only ±10 minutes around each workshop's start time; registering the same
 * logic 3x/hour instead of 1x keeps every workshop start within ~10 minutes
 * of a run, without adding an external scheduler (Cloudflare cron, etc.).
 */
export async function processCheckinRemindersTick0() {
    return processCheckinReminders().catch((err) => {
        console.error('[jobs] processCheckinRemindersTick0 failed:', err?.message || err);
        return { sent: 0, skipped: 0, scanned: 0 };
    });
}
export async function processCheckinRemindersTick20() {
    return processCheckinReminders().catch((err) => {
        console.error('[jobs] processCheckinRemindersTick20 failed:', err?.message || err);
        return { sent: 0, skipped: 0, scanned: 0 };
    });
}
export async function processCheckinRemindersTick40() {
    return processCheckinReminders().catch((err) => {
        console.error('[jobs] processCheckinRemindersTick40 failed:', err?.message || err);
        return { sent: 0, skipped: 0, scanned: 0 };
    });
}

/** Hourly (jobs.config): adds future calendar bookings missing from WorkshopOrders. Failures surface as a failed job run. */
export async function fillMissingFutureOrdersHourly() {
    return fillMissingFutureOrders();
}

/** Daily (jobs.config): net-term quote payment sync + due-date reminders. */
export async function processQuotePaymentRemindersDaily() {
    return processQuotePaymentReminders().catch((err) => {
        console.error('[jobs] processQuotePaymentReminders failed:', err?.message || err);
        return { open: 0, reminded: 0 };
    });
}

export async function cleanupStaleConversations() {
    const cutoff = new Date(Date.now() - CONVERSATION_STALE_HOURS * 3600000);

    const stale = await wixData.query('UserConversations')
        .lt('lastActive', cutoff)
        .or(
            wixData.query('UserConversations')
                .isEmpty('lastActive')
                .lt('_createdDate', cutoff)
        )
        .limit(500)
        .find(SA)
        .catch((err) => {
            console.error('[jobs] cleanupStaleConversations query failed:', err?.message || err);
            return { items: [] };
        });

    let deleted = 0;
    for (const record of stale.items || []) {
        await deleteConversation(record.conversationId);
        await wixData.remove('UserConversations', record._id, SA).catch((err) => {
            console.error('[jobs] cleanupStaleConversations: failed to remove record', record._id, err?.message || err);
        });
        deleted++;
    }

    // if (deleted) console.log(`[jobs] cleanupStaleConversations: deleted ${deleted} stale conversation(s)`);
    return { deleted };
}

const OUTBOX_RETENTION_DAYS = 7;
const OUTBOX_PURGE_BATCH = 1000;
const OUTBOX_PURGE_MAX_BATCHES = 5;

/**
 * Scheduled job (daily, jobs.config). Deletes NotificationOutbox rows whose
 * _createdDate is older than 7 days. Dedup and rate-limit only read the last
 * 24h, so this does not drop a message the sender still needs.
 * One run loops batches so an existing backlog clears without waiting a week.
 */
export async function cleanupNotificationOutbox() {
    const cutoff = new Date(Date.now() - OUTBOX_RETENTION_DAYS * 86400000);
    let deleted = 0;

    for (let batch = 0; batch < OUTBOX_PURGE_MAX_BATCHES; batch++) {
        const stale = await wixData.query('NotificationOutbox')
            .lt('_createdDate', cutoff)
            .limit(OUTBOX_PURGE_BATCH)
            .find(SA)
            .catch((err) => {
                console.error('[jobs] cleanupNotificationOutbox query failed:', err?.message || err);
                return { items: [] };
            });

        const ids = (stale.items || []).map((row) => row._id).filter(Boolean);
        if (!ids.length) break;

        const result = await wixData.bulkRemove('NotificationOutbox', ids, SA).catch((err) => {
            console.error('[jobs] cleanupNotificationOutbox bulkRemove failed:', err?.message || err);
            return null;
        });
        if (!result) break;

        const removed = result.removed ?? Math.max(0, ids.length - (result.errors?.length || 0));
        if (result.errors?.length) {
            console.warn(`[jobs] cleanupNotificationOutbox: ${result.errors.length} row(s) failed`, JSON.stringify(result.errors.slice(0, 3)));
        }
        deleted += removed;
        if (!removed || ids.length < OUTBOX_PURGE_BATCH) break;
    }

    return { deleted };
}
