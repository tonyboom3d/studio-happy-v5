/**
 * Employee-system notifications — sent via ManyChat (see manychatService.jsw
 * → sendStaffManyChat), not Green API. The actual approved WhatsApp message
 * content lives in the ManyChat flow itself, routed by the `actionKey`
 * (custom field `action_key`); the CMS `WhatsApp_Templates` rows below are
 * kept only as a **read-only reference/preview** of what each actionKey's
 * message looks like — editing them no longer changes what gets sent.
 */
import wixData from 'wix-data';
import { getRolePermissionValue } from 'backend/staffRoles.js';
import { sendStaffManyChat } from 'backend/manychatService.jsw';

const SA = { suppressAuth: true };

export const EMPLOYEE_ACTION_KEYS = {
    employee_availability_nudge: {
        label: 'תזכורת הגשת זמינות (יזום ע"י מנהל)',
        placeholders: ['displayName', 'monthKey', 'portalLink'],
    },
    employee_shift_assigned: {
        label: 'שיבוץ למשמרת (ידני)',
        placeholders: ['displayName', 'detail', 'dow', 'date', 'portalLink'],
    },
    employee_shift_cancelled: {
        label: 'ביטול שיבוץ למשמרת',
        placeholders: ['displayName', 'dow', 'date', 'portalLink'],
    },
    employee_availability_approved: {
        label: 'הגשה מתחת למכסה — אושרה',
        placeholders: ['displayName', 'monthKey', 'commentLine'],
    },
    employee_availability_rejected: {
        label: 'הגשה מתחת למכסה — לא אושרה, יש לערוך',
        placeholders: ['displayName', 'monthKey', 'commentLine'],
    },
    manager_availability_approval: {
        label: 'הגשה מתחת למכסה ממתינה לאישור מנהל',
        placeholders: ['employeeName', 'monthKey'],
    },
    employee_vacation_approved: {
        label: 'יום חופש אושר',
        placeholders: ['displayName', 'date', 'commentLine'],
    },
    employee_vacation_rejected: {
        label: 'יום חופש לא אושר',
        placeholders: ['displayName', 'date', 'commentLine'],
    },
    employee_submission_approved: {
        label: 'אישור הגשת משמרת',
        placeholders: ['displayName', 'dow', 'date', 'duty', 'portalLink'],
    },
    employee_submission_rejected: {
        label: 'דחיית הגשת משמרת',
        placeholders: ['displayName', 'dow', 'date', 'portalLink'],
    },
    employee_shift_offer_standby: {
        label: 'הצעת משמרת ממתינה (רשימת המתנה)',
        placeholders: ['displayName', 'workshopName', 'date', 'portalLink'],
    },
    manager_open_call: {
        label: 'קריאה פתוחה למנהלים — חסר עובד',
        placeholders: ['workshopName', 'date'],
    },
    employee_auto_assigned_booking: {
        label: 'שיבוץ אוטומטי עקב הזמנה חדשה',
        placeholders: ['displayName', 'workshopName', 'date', 'portalLink'],
    },
    employee_confirm_request_shortnotice: {
        label: 'הצעת שיבוץ בהתראה קצרה (דורש אישור)',
        placeholders: ['displayName', 'workshopName', 'date', 'hoursWindow', 'portalLink'],
    },
    employee_availability_deadline_reminder: {
        label: 'תזכורת דדליין הגשת זמינות (אוטומטי)',
        placeholders: ['displayName', 'daysUntilDeadline', 'periodStart', 'periodEnd', 'quotaSubmitted', 'quotaRequired', 'portalLink'],
    },
    employee_weekend_requirement_reminder: {
        label: 'תזכורת דרישת סופ"ש (שישי/שבת) — חוסם הגשת משמרות א׳–ה׳ (אוטומטי)',
        placeholders: ['displayName', 'daysUntilDeadline', 'weekendSummary', 'portalLink'],
    },
    employee_preworkshop_confirm: {
        label: 'אישור הגעה לפני סדנה (תזכורת שלב 1/2)',
        placeholders: ['prefix', 'displayName', 'workshopName', 'date', 'timeSuffix', 'confirmLink'],
    },
    manager_confirmation_escalation: {
        label: 'התראת מנהלים — אין אישור הגעה',
        placeholders: ['displayName', 'workshopName', 'date', 'time'],
    },
    manager_employee_declined_confirmation: {
        label: 'התראת מנהלים — עובד ביטל הגעה',
        placeholders: ['employeeName', 'workshopName', 'date', 'notesLine'],
    },
    employee_swap_request_target: {
        label: 'בקשת החלפת משמרת — לעובד המחליף',
        placeholders: ['requesterName', 'workshopName', 'date', 'startTime', 'endTime', 'swapLink'],
    },
    employee_swap_declined_by_target: {
        label: 'החלפת משמרת נדחתה ע"י המחליף (למבקש)',
        placeholders: ['targetName', 'date', 'workshopName'],
    },
    employee_swap_accepted_by_target: {
        label: 'החלפת משמרת אושרה ע"י המחליף (למבקש)',
        placeholders: ['targetName', 'date', 'workshopName'],
    },
    manager_swap_pending_approval: {
        label: 'בקשת החלפה ממתינה לאישור מנהל',
        placeholders: ['requesterName', 'targetName', 'workshopName', 'date', 'startTime', 'endTime', 'swapLink'],
    },
    employee_swap_manager_approved: {
        label: 'החלטת מנהל בבקשת החלפה — אושרה',
        placeholders: ['detail'],
    },
    employee_swap_manager_declined: {
        label: 'החלטת מנהל בבקשת החלפה — נדחתה',
        placeholders: ['detail', 'commentLine'],
    },
    manager_shift_change_request: {
        label: 'בקשת שינוי/מחיקת משמרת למנהלים',
        placeholders: ['employeeName', 'requestTypeLabel', 'date', 'existingStart', 'existingEnd', 'requestedLine', 'notesLine', 'reviewLink'],
    },
    employee_shifts_digest: {
        label: 'סיכום שיבוצים מרוכז (אוטומטי — נשלח במקום כמה הודעות בודדות)',
        placeholders: ['displayName', 'count', 'shiftList', 'portalLink'],
    },
    manager_notifications_digest: {
        label: 'סיכום התראות מרוכז למנהלים (אוטומטי)',
        placeholders: ['count', 'itemList'],
    },
    employee_pending_items_alert: {
        label: 'התראה על פריטים ממתינים לאישור (קישור מרוכז)',
        placeholders: ['displayName', 'count', 'pendingLink'],
    },
    manager_pending_items_alert: {
        label: 'התראה למנהלים על פריטים ממתינים לאישור (קישור מרוכז)',
        placeholders: ['count', 'pendingLink'],
    },
    manager_reschedule_request: {
        label: '🔴 בקשת שינוי מועד סדנה ממתינה לאישור מנהל',
        placeholders: ['organizerName', 'organizerPhone', 'workshopName', 'currentDate', 'requestedDate', 'orderNumber', 'reviewLink'],
    },
    manager_quote_conflict: {
        label: '🔴 התנגשות ביומן בהצעת מחיר / חסימת יומן נכשלה',
        placeholders: ['customerName', 'eventDate', 'eventTime', 'quoteNumber', 'totalAmount', 'workshopName', 'eventMode', 'participants', 'overlapCount', 'detail'],
    },
    manager_quote_signed: {
        label: 'הצעת מחיר נחתמה',
        placeholders: ['customerName', 'eventDate', 'eventTime', 'quoteNumber', 'totalAmount'],
    },
    manager_quote_transfer_proof: {
        label: 'הועלתה אסמכתת העברה להצעת מחיר (ממתין לאישור)',
        placeholders: ['customerName', 'eventDate', 'eventTime', 'quoteNumber', 'totalAmount', 'amount', 'stage'],
    },
    manager_quote_paid: {
        label: 'התקבל תשלום להצעת מחיר',
        placeholders: ['customerName', 'eventDate', 'eventTime', 'quoteNumber', 'totalAmount', 'amount', 'stage'],
    },
    customer_quote_paid: {
        label: 'ללקוח — אישור תשלום להצעת מחיר (audience=customer)',
        placeholders: ['customerName', 'quoteNumber', 'amount', 'stage', 'paidAmount', 'totalAmount', 'balanceAmount', 'balanceDueDate', 'isFullyPaid', 'paymentSummary', 'eventDate', 'eventTime', 'workshopName', 'eventMode', 'participants', 'eventAddress', 'quoteLink'],
    },
    customer_quote_payment_due: {
        label: 'ללקוח — תזכורת תשלום (שוטף+) עם קישור לתשלום (audience=customer)',
        placeholders: ['customerName', 'quoteNumber', 'eventDate', 'totalAmount', 'paidAmount', 'balanceAmount', 'balanceDueDate', 'paymentSummary', 'quoteLink'],
    },
    manager_quote_payment_due: {
        label: 'למנהלים — הגיע מועד תשלום (שוטף+) להצעת מחיר',
        placeholders: ['customerName', 'quoteNumber', 'eventDate', 'totalAmount', 'paidAmount', 'balanceAmount', 'balanceDueDate', 'paymentSummary', 'quoteLink'],
    },
    customer_quote_sketch_link: {
        label: 'ללקוח — קישור לבחירת סקיצות (טאפטינג) אחרי תשלום הצעת מחיר (audience=customer)',
        placeholders: ['customerName', 'workshopName', 'eventDate', 'eventTime', 'itemCount', 'sketchLink', 'sketchOrderId'],
    },
    employee_quote_assigned: {
        label: 'שיבוץ עובד לאירוע פרטי (הצעת מחיר) — כולל תפקיד והגעה מוקדמת',
        placeholders: ['displayName', 'customerName', 'quoteNumber', 'eventDate', 'eventTime', 'workshopName', 'eventMode', 'participants', 'eventAddress', 'role', 'arrivalTime', 'arrivalEarly', 'arrivalNote'],
    },
    employee_quote_unassigned: {
        label: 'הסרת עובד מאירוע פרטי',
        placeholders: ['displayName', 'customerName', 'quoteNumber', 'eventDate', 'eventTime'],
    },
    employee_quote_cancelled: {
        label: 'ביטול אירוע פרטי — לעובדים ששובצו',
        placeholders: ['displayName', 'customerName', 'quoteNumber', 'eventDate', 'eventTime'],
    },
    addon_out_of_stock: {
        label: 'התראת מלאי — תוסף בסטודיו נגמר (אוטומטי)',
        placeholders: ['addOnTitle', 'workshopTitle', 'remainingStock'],
    },
    employee_pickup_arrival: {
        label: 'לקוח מגיע לאיסוף פריט בסדנה (תיאום איסוף, אוטומטי)',
        placeholders: ['displayName', 'organizerName', 'organizerPhone', 'pickupItemsLine', 'workshopName', 'date', 'timeWindow'],
    },
    employee_ceramic_photos: {
        label: 'קישור לצילום כלי קרמיקה בתחילת סדנה (אוטומטי)',
        placeholders: ['displayName', 'workshopName', 'date', 'timeWindow', 'photoLink'],
    },
};

/** Replaces {{key}} tokens; unknown/missing vars render as empty string. */
export function renderTemplate(body, vars = {}) {
    return String(body || '').replace(/\{\{\s*(\w+)\s*\}\}/g, (_, key) => {
        const v = vars[key];
        return v === undefined || v === null ? '' : String(v);
    });
}

/**
 * Sends one employee notification via ManyChat (action_key + vars →
 * ManyChat custom fields, shared staff flow). Returns true if actually sent
 * (false on missing phone or ManyChat failure — sendStaffManyChat never throws).
 */
export async function sendEmployeeTemplateMessage(actionKey, phone, vars = {}, audience = 'employee') {
    if (!phone) {
        console.warn(`[employeeTemplates] no phone for actionKey=${actionKey} — skipping send`);
        return false;
    }
    const result = await sendStaffManyChat(actionKey, phone, audience, vars);
    return !!result.sent;
}

/** Sends the same notification to every manager (manageScheduling + phone) via ManyChat. */
export async function sendEmployeeTemplateToManagers(actionKey, vars = {}, rolesById = null) {
    const roles = rolesById
        ? Object.values(rolesById)
        : (await wixData.query('Dashboard_Roles').ne('active', false).limit(1000).find(SA).catch(() => ({ items: [] }))).items || [];
    const managers = roles.filter(r => getRolePermissionValue(r, 'manageScheduling') && r.phone);
    let sent = 0;
    for (const m of managers) {
        const result = await sendStaffManyChat(actionKey, m.phone, 'manager', vars);
        if (result.sent) sent++;
    }
    return sent;
}
