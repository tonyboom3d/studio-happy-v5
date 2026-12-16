// Cashier-based fallback for 90x90 upgrade payments when the Wix Pay event never arrives.
import { httpClient } from '@wix/essentials';
import { normalizePayStatus } from 'backend/quotePayments.js';

/** @returns {Promise<Map<string,'paid'|'failed'|'refunded'|'pending'>>} paymentId -> status (paid wins) */
export async function fetchCashierStatuses(fromDate) {
    const map = new Map();
    const from = new Date(new Date(fromDate).getTime() - 60 * 60 * 1000).toISOString();
    const res = await httpClient.fetchWithAuth(
        `https://www.wixapis.com/payments/v2/transactions?from=${encodeURIComponent(from)}&limit=100&order=date:desc`
    );
    if (!res.ok) {
        console.warn('[upgradePaymentSync] cashier list failed', res.status);
        return map;
    }
    const data = await res.json();
    for (const t of data.transactions || []) {
        const id = t.order?.id;
        const s = normalizePayStatus(t.status);
        if (!id || !s) continue;
        if (map.get(id) !== 'paid') map.set(id, s);
    }
    return map;
}
