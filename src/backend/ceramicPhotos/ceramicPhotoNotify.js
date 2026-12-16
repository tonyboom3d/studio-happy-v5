/**
 * ceramicPhotos/ceramicPhotoNotify.js — hourly job step: when a ceramics
 * workshop is starting, WhatsApps ONE assigned employee the tokenized link to
 * the photo page (/ceramic-photos). See ceramicPhotoSession.js for fields.
 *
 * Idempotent via WorkshopOrders.ceramicPhotoNotifiedAt (set only after a
 * successful send, so a failed send retries on the next hourly run while the
 * workshop is still within the window).
 */
import wixData from 'wix-data';
import { toDateKey } from 'backend/availabilityRules.js';
import { loadWorkshopTypeMap } from 'backend/schedulingEngine.js';
import { pickStaffRecipient } from 'backend/pickupScheduling.js';
import { sendEmployeeTemplateMessage, sendEmployeeTemplateToManagers } from 'backend/employeeTemplates.js';
import { mergePatchWorkshopOrder } from 'backend/workshopOrderPatch.js';
import {
    isCeramicsOrder,
    generateSessionToken,
    buildPhotoLink,
    getOrderEndMs,
    CERAMICS_WORKSHOP_LABEL,
} from 'backend/ceramicPhotos/ceramicPhotoSession.js';

const SA = { suppressAuth: true };
const ISRAEL_TZ = 'Asia/Jerusalem';
const LEAD_MS = 30 * 60 * 1000;
const LOOKBACK_MS = 2 * 60 * 60 * 1000;

function fmtTime(d) {
    return new Intl.DateTimeFormat('he-IL', { timeZone: ISRAEL_TZ, hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(d));
}

function fmtDate(d) {
    return new Intl.DateTimeFormat('he-IL', { timeZone: ISRAEL_TZ, weekday: 'long', day: 'numeric', month: 'numeric', year: 'numeric' }).format(new Date(d));
}

function groupKey(order) {
    return order.sessionId ? `sid:${order.sessionId}` : `start:${new Date(order.workshopStart).getTime()}`;
}

export async function processCeramicPhotoNotifications(now = new Date()) {
    const report = { scanned: 0, sent: 0, failed: 0 };
    const nowMs = now.getTime();

    const result = await wixData.query('WorkshopOrders')
        .eq('status', 'paid')
        .gt('workshopStart', new Date(nowMs - LOOKBACK_MS))
        .le('workshopStart', new Date(nowMs + LEAD_MS))
        .limit(300)
        .find(SA)
        .catch(() => ({ items: [] }));

    const orders = (result.items || []).filter((o) => isCeramicsOrder(o) && !o.cancelledAt);
    if (!orders.length) return report;

    const groups = new Map();
    for (const order of orders) {
        const key = groupKey(order);
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(order);
    }

    const { serviceIdToTypeId } = await loadWorkshopTypeMap().catch(() => ({ serviceIdToTypeId: {} }));

    for (const group of groups.values()) {
        report.scanned++;
        if (group.some((o) => o.ceramicPhotoNotifiedAt)) continue;

        try {
            const token = group.find((o) => o.ceramicPhotoToken)?.ceramicPhotoToken || generateSessionToken();
            for (const order of group.filter((o) => o.ceramicPhotoToken !== token)) {
                await mergePatchWorkshopOrder(order._id, { ceramicPhotoToken: token }, 'ceramicPhotoNotify.assignToken');
            }

            const sample = group[0];
            const start = Math.min(...group.map((o) => new Date(o.workshopStart).getTime()));
            const end = Math.max(...group.map(getOrderEndMs));
            const vars = {
                workshopName: CERAMICS_WORKSHOP_LABEL,
                date: fmtDate(start),
                timeWindow: `${fmtTime(start)}-${fmtTime(end)}`,
                photoLink: buildPhotoLink(token),
            };

            const role = await pickStaffRecipient(toDateKey(new Date(start)), serviceIdToTypeId[sample.serviceId]).catch(() => null);
            let sent = false;
            if (role?.phone) {
                sent = await sendEmployeeTemplateMessage('employee_ceramic_photos', role.phone, { ...vars, displayName: role.displayName || 'עובד/ת' }, 'employee');
            } else {
                sent = (await sendEmployeeTemplateToManagers('employee_ceramic_photos', { ...vars, displayName: '' })) > 0;
            }

            if (!sent) {
                report.failed++;
                continue;
            }
            const notifiedAt = now.toISOString();
            for (const order of group) {
                await mergePatchWorkshopOrder(order._id, { ceramicPhotoNotifiedAt: notifiedAt }, 'ceramicPhotoNotify.markNotified');
            }
            report.sent++;
        } catch (err) {
            console.error('[ceramicPhotoNotify] group failed:', err?.message || err);
            report.failed++;
        }
    }

    return report;
}
