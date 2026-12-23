// Deferred-payment quotes (שוטף+ or chosen date): syncs open payments and sends the due-date reminder (customer + managers) once per due date.
import wixData from 'wix-data';
import { NET_TERM_OPTIONS, PAY_BY_DATE } from 'public/custom-elements/quote-terms/netTerms.js';
import { syncPendingOnlinePayments } from 'backend/quotePayments.js';
import { quoteVars, manyChatVars } from 'backend/quoteNotify.js';
import { buildQuoteUrl } from 'backend/quoteBuilder.js';
import { writeQuoteLog } from 'backend/quoteLog.js';
import { sendEmployeeTemplateMessage } from 'backend/employeeTemplates.js';
import { sendQuoteDueManagerAlert } from 'backend/manychatService.jsw';

const SA = { suppressAuth: true, suppressHooks: true };
const SYSTEM = { type: 'system', name: 'מערכת', userId: '' };
const TZ = 'Asia/Jerusalem';

const ilDay = (value) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(value));
const isSaturday = (value) => new Intl.DateTimeFormat('en-US', { timeZone: TZ, weekday: 'short' }).format(value) === 'Sat';

const isDue = (q, today) => q?.status === 'signed'
    && !['paid_full', 'awaiting_transfer_approval'].includes(q.paymentStatus)
    && !!q.balanceDueDate && ilDay(q.balanceDueDate) <= today;

/** A failed send keeps its key unset, so the next run retries it. */
async function remind(quote) {
    const due = ilDay(quote.balanceDueDate);
    const done = quote.remindersSent || [];
    const customerKey = `net_customer:${due}`;
    const managersKey = `net_managers:${due}`;
    if (done.includes(customerKey) && done.includes(managersKey)) return false;

    const vars = manyChatVars({ ...quoteVars(quote), quoteLink: await buildQuoteUrl(quote.publicToken) });
    const sent = [];
    if (!done.includes(customerKey) && await sendEmployeeTemplateMessage('customer_quote_payment_due', quote.customerPhone, vars, 'customer')) sent.push(customerKey);
    if (!done.includes(managersKey) && (await sendQuoteDueManagerAlert(vars)).sent) sent.push(managersKey);
    if (!sent.length) return false;

    const fresh = await wixData.get('Quotes', quote._id, SA);
    await wixData.update('Quotes', { ...fresh, remindersSent: [...(fresh.remindersSent || []), ...sent] }, SA);
    await writeQuoteLog(quote._id, 'payment_reminder_sent', { due, sent }, SYSTEM);
    return true;
}

export async function processQuotePaymentReminders(now = new Date()) {
    const open = await wixData.query('Quotes')
        .eq('status', 'signed').hasSome('netTermDays', [PAY_BY_DATE, ...NET_TERM_OPTIONS]).ne('paymentStatus', 'paid_full')
        .limit(500).find(SA);
    const today = ilDay(now);
    let reminded = 0;
    for (const row of open.items) {
        try {
            // The payment event may never arrive: sync before deciding.
            await syncPendingOnlinePayments(row._id);
            const quote = await wixData.get('Quotes', row._id, SA);
            if (!isSaturday(now) && isDue(quote, today) && await remind(quote)) reminded++;
        } catch (err) {
            console.error('[quotePaymentReminders] failed:', row._id, err?.message || err);
        }
    }
    return { open: open.items.length, reminded };
}
