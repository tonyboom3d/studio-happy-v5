// Net payment terms ("שוטף + N"): due date = end of the event month + N days. Shared by backend and custom elements.
export const NET_TERM_OPTIONS = [30, 45, 60];

export const netDays = (q) => (NET_TERM_OPTIONS.includes(Number(q?.netTermDays)) ? Number(q.netTermDays) : 0);

// netTermDays = PAY_BY_DATE: pay by a manually chosen balanceDueDate (may fall after the event).
export const PAY_BY_DATE = -1;
export const isCustomDue = (q) => Number(q?.netTermDays) === PAY_BY_DATE;
/** Payment is collected after signing, on the due date. */
export const isDeferred = (q) => netDays(q) > 0 || isCustomDue(q);

export const netLabel = (days) => `שוטף + ${days}`;

export function netDueDate(eventDate, days) {
    const date = eventDate ? new Date(eventDate) : null;
    if (!date || Number.isNaN(date.getTime()) || !Number(days)) return null;
    const [year, month] = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem', year: 'numeric', month: '2-digit', day: '2-digit' })
        .format(date).split('-').map(Number);
    return new Date(Date.UTC(year, month, Number(days), 9)); // month is already "next month" (0-based), day 0 = end of event month
}
