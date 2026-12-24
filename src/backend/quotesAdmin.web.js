// Admin (dashboard page) web methods for the quotes system. All Permissions.Admin.
import { Permissions, webMethod } from 'wix-web-module';
import wixData from 'wix-data';
import { auth } from '@wix/essentials';
import { computeAmounts } from 'backend/quotePricing.js';
import { toManyChatPhone, getQuoteSettings, cleanStaffDuties, LOCKED_STATUSES, SIGNED_EDITABLE_FIELDS } from 'backend/quoteCore.js';
import { writeQuoteLog } from 'backend/quoteLog.js';
import { quoteError } from 'backend/quoteErrors.js';
import { diffQuote } from 'backend/quoteDiff.js';
import { VENUE_FIELDS, VENUE_TYPES } from 'backend/quoteVenue.js';
import { backfillQuoteLeads } from 'backend/quoteLeadsSync.js';
import { buildPreparedFields, buildQuoteUrl, quoteTemplateHtml, refreshOpenAmounts, resolveTemplate } from 'backend/quoteBuilder.js';
import { recomputePaymentState } from 'backend/quotePayments.js';
import { sendQuoteEmail } from 'backend/quoteNotify.js';
import { onQuotePaid } from 'backend/quotePostPayment.js';
import { releaseQuoteCalendar } from 'backend/quoteCalendar.js';
import { syncStaffNotifications, notifyStaffCancelled } from 'backend/quoteStaffNotify.js';
import { sendQuoteLinkManyChat } from 'backend/manychatService.jsw';
import { NET_TERM_OPTIONS, PAY_BY_DATE, netDays, netDueDate, isCustomDue, isDeferred } from 'public/custom-elements/quote-terms/netTerms.js';
import {
    renderTemplate, sanitizeHtml, PLACEHOLDERS, FIELD_OPTIONS, DEFAULT_TEMPLATE_FIELDS, OPTIONAL_FIELDS, buildTemplateHtml, parseTemplateConfig,
} from 'backend/quoteTemplates.js';
import { QUOTE_RUG_SIZES, syncQuoteRugSize } from 'backend/quoteSketches.js';

const SA = { suppressAuth: true, suppressHooks: true };

const EDITABLE_FIELDS = [
    'customerName', 'customerEmail', 'customerPhone', 'companyName', 'companyRole', 'eventLocation', 'eventAddress',
    'participants', 'adults', 'eventDate', 'eventStartTime', 'eventEndTime', 'workshopId', 'requestedWorkshop', 'workshopClosed', 'rugSize',
    'requiredInstructors', 'extras', 'basePrice', 'priceOverride', 'depositType', 'depositValue', 'eventType',
    'balanceDueDate', 'netTermDays', 'expiresAt', 'allowOnlinePayment', 'allowBankTransfer', 'notes', 'notesVisibleToStaff', 'assignedStaffIds', 'staffDuties', 'templateId',
    ...VENUE_FIELDS,
];

const SETTINGS_FIELDS = [
    'bankDetailsText', 'brandColor', 'defaultDepositType', 'defaultDepositValue', 'defaultExpiryDays',
    'defaultBalanceDaysBeforeEvent', 'balanceReminderDaysBefore', 'quotePageUrl', 'thankYouPageUrl',
    'managerSubscriberIds', 'manychatQuoteFlowNs', 'calendarScheduleId',
];

const DATE_FIELDS = ['eventDate', 'balanceDueDate', 'expiresAt'];

async function getActor(actorName) {
    let userId = '';
    try {
        const info = await auth.getTokenInfo();
        if (info?.subjectType === 'USER') userId = info.subjectId || '';
    } catch (_) { /* identity unavailable */ }
    // actorName is self-declared by the dashboard CE; userId is the trusted part.
    return { type: 'admin', name: String(actorName || '').slice(0, 80), userId };
}

function pick(obj, keys) {
    const out = {};
    keys.forEach((k) => { if (obj[k] !== undefined) out[k] = obj[k]; });
    return out;
}

function toDate(value) {
    if (!value) return null;
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? null : d;
}

const ilDay = (value) => {
    const d = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(d.getTime())) return '';
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
};

export const updateQuote = webMethod(Permissions.Admin, async (quoteId, patch = {}, actorName) => {
    try {
    const quote = await wixData.get('Quotes', quoteId, SA);
    if (!quote) throw new Error('NOT_FOUND:ההצעה לא נמצאה.');

    const locked = LOCKED_STATUSES.includes(quote.status);
    let allowedKeys = locked ? SIGNED_EDITABLE_FIELDS : EDITABLE_FIELDS;
    if (quote.status === 'cancelled') allowedKeys = ['notes', 'notesVisibleToStaff'];
    const changes = pick(patch, allowedKeys);
    if (!Object.keys(changes).length) return { quote, changed: [] };

    DATE_FIELDS.forEach((k) => { if (k in changes) changes[k] = toDate(changes[k]); });
    if (changes.rugSize && !QUOTE_RUG_SIZES.includes(changes.rugSize)) throw new Error('VALIDATION:גודל השטיח אינו תקין.');
    if ('netTermDays' in changes) {
        changes.netTermDays = Number(changes.netTermDays) || 0;
        if (changes.netTermDays && ![PAY_BY_DATE, ...NET_TERM_OPTIONS].includes(changes.netTermDays)) throw new Error('VALIDATION:תנאי התשלום אינם תקינים.');
    }
    if ('staffDuties' in changes) changes.staffDuties = cleanStaffDuties(changes.staffDuties);
    if ('customerPhone' in changes) changes.customerPhone = toManyChatPhone(changes.customerPhone);
    if ('requiredInstructors' in changes) changes.requiredInstructors = Math.max(0, parseInt(changes.requiredInstructors, 10) || 0);
    if ('eventType' in changes && !['birthday', 'event'].includes(changes.eventType)) throw new Error('VALIDATION:סוג האירוע אינו תקין.');
    if ('venueMode' in changes && !['studio', 'outside'].includes(changes.venueMode)) throw new Error('VALIDATION:מיקום האירוע אינו תקין.');
    if (changes.venueType && !VENUE_TYPES.includes(changes.venueType)) throw new Error('VALIDATION:סוג המקום אינו תקין.');
    VENUE_FIELDS.filter((k) => k in changes && !['venueMode', 'venueType'].includes(k)).forEach((k) => { changes[k] = String(changes[k] ?? '').trim().slice(0, k === 'venueNotes' ? 300 : 120); });
    if ('requestedWorkshop' in changes) {
        const tags = [...new Set(String(changes.requestedWorkshop || '').split(',').map((s) => s.trim()).filter(Boolean))].slice(0, 20);
        changes.requestedWorkshop = tags.map((t) => t.slice(0, 80)).join(', ');
    }

    if ('templateId' in changes) {
        changes.templateId = String(changes.templateId || '') || null;
        if (changes.templateId) {
            const t = await wixData.get('QuoteTemplates', changes.templateId, SA).catch(() => null);
            if (!t || t.active === false) throw new Error('VALIDATION:תבנית החוזה שנבחרה אינה קיימת.');
        }
        if (String(changes.templateId || '') !== String(quote.templateId || '')) changes.templateBodyHtml = '';
    }

    const next = { ...quote, ...changes };

    if (!locked) {
        if (changes.eventDate) {
            const nextDay = ilDay(changes.eventDate);
            const prevDay = quote.eventDate ? ilDay(quote.eventDate) : '';
            if (nextDay && nextDay < ilDay(new Date()) && nextDay !== prevDay) throw new Error('VALIDATION:לא ניתן לבחור תאריך שעבר.');
        }
        if (next.eventStartTime && next.eventEndTime && next.eventStartTime >= next.eventEndTime) {
            throw new Error('VALIDATION:שעת הסיום חייבת להיות אחרי שעת ההתחלה.');
        }
        if (next.expiresAt && next.eventDate && next.expiresAt > next.eventDate) {
            throw new Error('VALIDATION:תוקף ההצעה חייב להיות לפני תאריך האירוע.');
        }
        if (netDays(next)) {
            next.balanceDueDate = netDueDate(next.eventDate, netDays(next));
        } else if (next.eventDate && (isCustomDue(next)
            ? !next.balanceDueDate && Number(next.depositValue) > 0
            : isDeferred(quote) && (!next.balanceDueDate || next.balanceDueDate > next.eventDate))) {
            const days = Number((await getQuoteSettings())?.defaultBalanceDaysBeforeEvent) || 0;
            next.balanceDueDate = new Date(new Date(next.eventDate).getTime() - days * 86400000);
        }
        if (isCustomDue(next) && !next.balanceDueDate && !(Number(next.depositValue) > 0) && ['sent', 'viewed'].includes(next.status)) {
            throw new Error('VALIDATION:יש לבחור תאריך תשלום.');
        }
        if (!isDeferred(next) && next.balanceDueDate && next.eventDate && next.balanceDueDate > next.eventDate) {
            throw new Error('VALIDATION:מועד תשלום היתרה חייב להיות עד תאריך האירוע.');
        }
        if (!next.allowOnlinePayment && !next.allowBankTransfer) {
            throw new Error('VALIDATION:חייב להישאר אמצעי תשלום אחד פעיל.');
        }
        const amounts = computeAmounts(next);
        if (amounts.error) throw new Error(`VALIDATION:${amounts.error}`);
        const { error, ...fields } = amounts;
        Object.assign(next, fields);
    }

    let saved = await wixData.update('Quotes', next, SA);
    if ('rugSize' in changes || 'requestedWorkshop' in changes) await syncQuoteRugSize(saved);
    const actor = await getActor(actorName);
    const diff = await diffQuote(quote, saved, Object.keys(changes).filter((k) => k !== 'templateBodyHtml')).catch(() => []);
    if (diff.length) await writeQuoteLog(quoteId, 'quote_updated', { changes: diff }, actor);
    if ('assignedStaffIds' in changes || 'staffDuties' in changes) saved = await syncStaffNotifications(saved);
    return { quote: saved, changed: Object.keys(changes) };
    } catch (err) { return quoteError(err); }
});

export const cancelQuote = webMethod(Permissions.Admin, async (quoteId, actorName) => {
    try {
    const quote = await wixData.get('Quotes', quoteId, SA);
    if (!quote) throw new Error('NOT_FOUND:ההצעה לא נמצאה.');
    if (quote.status === 'cancelled') return { quote };
    let saved = await wixData.update('Quotes', { ...quote, status: 'cancelled' }, SA);
    await writeQuoteLog(quoteId, 'cancelled', { previousStatus: quote.status }, await getActor(actorName));
    const rel = await releaseQuoteCalendar(saved);
    if (rel.released) {
        saved = await wixData.update('Quotes', { ...saved, calendarEventId: null }, SA);
        await writeQuoteLog(quoteId, 'calendar_released', { eventId: quote.calendarEventId }, { type: 'system', name: 'מערכת', userId: '' });
    }
    await notifyStaffCancelled(quote);
    return { quote: saved };
    } catch (err) { return quoteError(err); }
});

export const saveSettings = webMethod(Permissions.Admin, async (patch = {}) => {
    try {
    const current = await getQuoteSettings();
    if (!current) throw new Error('NOT_FOUND:שורת ההגדרות לא נמצאה.');
    const saved = await wixData.update('QuoteSettings', { ...current, ...pick(patch, SETTINGS_FIELDS) }, SA);
    return { settings: saved };
    } catch (err) { return quoteError(err); }
});

// ---- Templates ----
export const listTemplates = webMethod(Permissions.Admin, async () => {
    try {
    const res = await wixData.query('QuoteTemplates').eq('active', true).ascending('name').limit(100).find(SA);
    const templates = res.items.map((t) => ({ ...t, config: parseTemplateConfig(t.bodyHtml) }));
    return { templates, placeholders: PLACEHOLDERS, fieldOptions: FIELD_OPTIONS, defaultFields: DEFAULT_TEMPLATE_FIELDS, optionalFields: OPTIONAL_FIELDS };
    } catch (err) { return quoteError(err); }
});

export const saveTemplate = webMethod(Permissions.Admin, async (tpl = {}, actorName) => {
    try {
    const name = String(tpl.name || '').trim().slice(0, 120);
    const bodyHtml = tpl.config ? buildTemplateHtml(tpl.config) : sanitizeHtml(tpl.bodyHtml);
    if (!name) throw new Error('VALIDATION:חסר שם לתבנית.');
    if (!bodyHtml.trim()) throw new Error('VALIDATION:תוכן התבנית ריק.');
    const probe = renderTemplate(bodyHtml, {});
    if (probe.error) throw new Error(`VALIDATION:${probe.error}`);
    const eventType = ['birthday', 'event'].includes(tpl.eventType) ? tpl.eventType : 'event';
    const doc = { name, bodyHtml, eventType, isDefault: !!tpl.isDefault, active: true };

    if (doc.isDefault) { // one default per event type
        const prev = await wixData.query('QuoteTemplates').eq('eventType', eventType).eq('isDefault', true).find(SA);
        await Promise.all(prev.items.filter((t) => t._id !== tpl._id).map((t) => wixData.update('QuoteTemplates', { ...t, isDefault: false }, SA)));
    }
    let saved;
    if (tpl._id) {
        const cur = await wixData.get('QuoteTemplates', tpl._id, SA);
        if (!cur) throw new Error('NOT_FOUND:התבנית לא נמצאה.');
        saved = await wixData.update('QuoteTemplates', { ...cur, ...doc }, SA);
    } else {
        saved = await wixData.insert('QuoteTemplates', doc, SA);
    }
    console.log('[quotesAdmin] template saved', saved._id, (await getActor(actorName)).name);
    return { template: saved };
    } catch (err) { return quoteError(err); }
});

export const deleteTemplate = webMethod(Permissions.Admin, async (templateId) => {
    try {
    const cur = await wixData.get('QuoteTemplates', templateId, SA);
    if (!cur) throw new Error('NOT_FOUND:התבנית לא נמצאה.');
    await wixData.update('QuoteTemplates', { ...cur, active: false, isDefault: false }, SA);
    return { ok: true };
    } catch (err) { return quoteError(err); }
});

function copiedTemplateName(name, taken) {
    const base = String(name || '').trim() || 'תבנית';
    const withCopy = (n) => {
        const suffix = n === 1 ? ' copy' : ` copy ${n}`;
        return `${base.slice(0, Math.max(0, 120 - suffix.length))}${suffix}`;
    };
    let n = 1;
    let candidate = withCopy(1);
    while (taken.has(candidate) && n < 99) {
        n += 1;
        candidate = withCopy(n);
    }
    return candidate;
}

export const duplicateTemplate = webMethod(Permissions.Admin, async (templateId, actorName) => {
    try {
    const cur = await wixData.get('QuoteTemplates', templateId, SA);
    if (!cur || cur.active === false) throw new Error('NOT_FOUND:התבנית לא נמצאה.');
    const existing = await wixData.query('QuoteTemplates').eq('active', true).limit(100).find(SA);
    const name = copiedTemplateName(cur.name, new Set(existing.items.map((t) => t.name)));
    const saved = await wixData.insert('QuoteTemplates', {
        name,
        bodyHtml: cur.bodyHtml,
        eventType: cur.eventType,
        isDefault: false,
        active: true,
    }, SA);
    console.log('[quotesAdmin] template duplicated', saved._id, (await getActor(actorName)).name);
    return { template: { ...saved, config: parseTemplateConfig(saved.bodyHtml) } };
    } catch (err) { return quoteError(err); }
});

function quoteTplLocked(quote) {
    if (LOCKED_STATUSES.includes(quote.status)) throw new Error('VALIDATION:ההצעה נעולה, אי אפשר לשנות את נוסח החוזה.');
}

export const getQuoteTemplate = webMethod(Permissions.Admin, async (quoteId, templateId) => {
    try {
    const quote = await wixData.get('Quotes', quoteId, SA);
    if (!quote) throw new Error('NOT_FOUND:ההצעה לא נמצאה.');
    const wanted = templateId || quote.templateId;
    const tpl = await resolveTemplate(wanted, quote.eventType);
    if (!tpl) throw new Error('VALIDATION:לא נמצאה תבנית.');
    const same = String(wanted || '') === String(quote.templateId || '');
    const custom = same ? String(quote.templateBodyHtml || '').trim() : '';
    const bodyHtml = custom || tpl.bodyHtml;
    const config = parseTemplateConfig(bodyHtml);
    return {
        templateId: tpl._id, name: tpl.name, customized: !!custom, legacy: !config, config, bodyHtml,
        placeholders: PLACEHOLDERS, fieldOptions: FIELD_OPTIONS, defaultFields: DEFAULT_TEMPLATE_FIELDS, optionalFields: OPTIONAL_FIELDS,
    };
    } catch (err) { return quoteError(err); }
});

export const saveQuoteTemplate = webMethod(Permissions.Admin, async (quoteId, config, actorName) => {
    try {
    const quote = await wixData.get('Quotes', quoteId, SA);
    if (!quote) throw new Error('NOT_FOUND:ההצעה לא נמצאה.');
    quoteTplLocked(quote);
    const bodyHtml = buildTemplateHtml(config || {});
    if (!bodyHtml.trim()) throw new Error('VALIDATION:תוכן התבנית ריק.');
    const probe = renderTemplate(bodyHtml, {});
    if (probe.error) throw new Error(`VALIDATION:${probe.error}`);
    const tpl = await resolveTemplate(quote.templateId, quote.eventType);
    const nextBody = bodyHtml === String(tpl?.bodyHtml || '') ? '' : bodyHtml;
    const prev = String(quote.templateBodyHtml || '');
    if (nextBody === prev) return { quote, customized: !!nextBody };
    const saved = await wixData.update('Quotes', { ...quote, templateBodyHtml: nextBody }, SA);
    await writeQuoteLog(quoteId, 'template_edited', { customized: !!nextBody }, await getActor(actorName));
    return { quote: saved, customized: !!nextBody };
    } catch (err) { return quoteError(err); }
});

export const resetQuoteTemplate = webMethod(Permissions.Admin, async (quoteId, actorName) => {
    try {
    const quote = await wixData.get('Quotes', quoteId, SA);
    if (!quote) throw new Error('NOT_FOUND:ההצעה לא נמצאה.');
    quoteTplLocked(quote);
    if (!String(quote.templateBodyHtml || '').trim()) return { quote };
    const saved = await wixData.update('Quotes', { ...quote, templateBodyHtml: '' }, SA);
    await writeQuoteLog(quoteId, 'template_edited', { customized: false, reset: true }, await getActor(actorName));
    return { quote: saved };
    } catch (err) { return quoteError(err); }
});

// ---- Builder ----
export const previewQuote = webMethod(Permissions.Admin, async (quoteId, templateId) => {
    try {
    const quote = await wixData.get('Quotes', quoteId, SA);
    if (!quote) throw new Error('NOT_FOUND:ההצעה לא נמצאה.');
    const wanted = templateId || quote.templateId;
    const tpl = await resolveTemplate(wanted, quote.eventType).catch((e) => { throw new Error(e?.message || 'VALIDATION:שגיאה בטעינת תבנית.'); });
    if (!tpl) throw new Error('VALIDATION:לא נמצאה תבנית. צרו תבנית וסמנו אותה כברירת מחדל.');
    const amounts = computeAmounts(quote);
    const view = amounts.error ? quote : { ...quote, ...amounts };
    const same = String(wanted || '') === String(quote.templateId || '');
    const out = renderTemplate(same ? quoteTemplateHtml(quote, tpl) : tpl.bodyHtml, view);
    if (out.error) throw new Error(`VALIDATION:${out.error}`);
    return { html: out.html, templateId: tpl._id };
    } catch (err) { return quoteError(err); }
});

/** lead|draft -> draft: validates, assigns token + number, defaults dates. */
export const prepareQuote = webMethod(Permissions.Admin, async (quoteId, templateId, actorName) => {
    try {
    const rethrow = (err, fallback) => { throw new Error(/^(VALIDATION|NOT_FOUND|ACCESS_DENIED):/.test(err?.message || '') ? err.message : (fallback || `VALIDATION:${err?.message || 'שגיאה לא ידועה'}`)); };
    const quote = await wixData.get('Quotes', quoteId, SA).catch((e) => rethrow(e, 'NOT_FOUND:ההצעה לא נמצאה.'));
    if (!quote) throw new Error('NOT_FOUND:ההצעה לא נמצאה.');
    if (!['lead', 'draft'].includes(quote.status)) throw new Error('VALIDATION:ההצעה כבר נשלחה או נעולה.');
    const tpl = await resolveTemplate(templateId || quote.templateId, quote.eventType).catch((e) => rethrow(e));
    if (!tpl) throw new Error('VALIDATION:לא נמצאה תבנית. צרו תבנית וסמנו אותה כברירת מחדל.');
    const rendered = renderTemplate(quoteTemplateHtml(quote, tpl), quote);
    if (rendered.error) throw new Error(`VALIDATION:${rendered.error}`);

    const fields = await buildPreparedFields(quote, tpl._id).catch((e) => rethrow(e));
    const saved = await wixData.update('Quotes', { ...quote, ...fields }, SA).catch((e) => rethrow(e, 'VALIDATION:שגיאה בשמירת ההצעה.'));
    const url = await buildQuoteUrl(saved.publicToken).catch((e) => rethrow(e));
    await writeQuoteLog(quoteId, quote.status === 'lead' ? 'quote_prepared' : 'quote_reprepared', { templateId: tpl._id }, await getActor(actorName).catch(() => ({ type: 'admin', name: actorName || '' })));
    return { quote: saved, url };
    } catch (err) { return quoteError(err); }
});

export const getQuoteLink = webMethod(Permissions.Admin, async (quoteId, actorName) => {
    try {
    let quote = await wixData.get('Quotes', quoteId, SA);
    if (!quote?.publicToken) throw new Error('VALIDATION:ההצעה עדיין לא הוכנה לשליחה.');
    if (quote.status === 'draft') { // link handed out manually = sent
        quote = await wixData.update('Quotes', { ...quote, status: 'sent' }, SA);
        await writeQuoteLog(quoteId, 'link_copied', {}, await getActor(actorName));
    }
    return { url: await buildQuoteUrl(quote.publicToken) };
    } catch (err) { return quoteError(err); }
});

// ---- Sending ----
/** channels: ['email','whatsapp']. Marks draft as sent when at least one channel succeeds. */
export const sendQuote = webMethod(Permissions.Admin, async (quoteId, channels = [], actorName) => {
    try {
    let quote = await refreshOpenAmounts(await wixData.get('Quotes', quoteId, SA));
    if (!quote?.publicToken || !['draft', 'sent', 'viewed'].includes(quote.status)) throw new Error('VALIDATION:ההצעה אינה ניתנת לשליחה (יש להכין אותה קודם).');
    const actor = await getActor(actorName);
    const results = {};
    if (channels.includes('email')) {
        results.email = await sendQuoteEmail(quote);
        if (results.email.sent) await writeQuoteLog(quoteId, 'email_sent', {}, actor);
    }
    if (channels.includes('whatsapp')) {
        results.whatsapp = await sendQuoteLinkManyChat(quoteId);
        if (results.whatsapp.sent) await writeQuoteLog(quoteId, 'sent_whatsapp', {}, actor);
    }
    if (Object.values(results).some((r) => r.sent) && quote.status === 'draft') {
        quote = await wixData.update('Quotes', { ...(await wixData.get('Quotes', quoteId, SA)), status: 'sent' }, SA);
    }
    return { results, status: quote.status };
    } catch (err) { return quoteError(err); }
});

// ---- Bank transfer review ----
async function pendingBankRow(quoteId) {
    const res = await wixData.query('QuotePayments').eq('quoteId', quoteId).eq('method', 'bank_transfer').eq('status', 'pending').descending('_createdDate').limit(1).find(SA);
    if (!res.items[0]) throw new Error('NOT_FOUND:אין העברה בנקאית הממתינה לאישור.');
    return res.items[0];
}

export const approveBankTransfer = webMethod(Permissions.Admin, async (quoteId, actorName) => {
    try {
    const row = await pendingBankRow(quoteId);
    const actor = await getActor(actorName);
    await wixData.update('QuotePayments', { ...row, status: 'paid', paidAt: new Date(), approvedBy: actor.name || actor.userId }, SA);
    await recomputePaymentState(quoteId);
    await writeQuoteLog(quoteId, 'transfer_approved', { stage: row.stage, amount: row.amount }, actor);
    await onQuotePaid(quoteId, row);
    return { quote: await wixData.get('Quotes', quoteId, SA) };
    } catch (err) { return quoteError(err); }
});

export const rejectBankTransfer = webMethod(Permissions.Admin, async (quoteId, actorName) => {
    try {
    const row = await pendingBankRow(quoteId);
    const actor = await getActor(actorName);
    await wixData.update('QuotePayments', { ...row, status: 'rejected', approvedBy: actor.name || actor.userId }, SA);
    const quote = await recomputePaymentState(quoteId);
    await writeQuoteLog(quoteId, 'transfer_rejected', { stage: row.stage, amount: row.amount }, actor);
    return { quote };
    } catch (err) { return quoteError(err); }
});

/**
 * Admin marks the remaining balance as paid (cash, bank, card machine...). The note is mandatory.
 * Calendar + staff follow the normal paid flow. The customer confirmation goes out now only if the quote is signed;
 * otherwise it is sent when the customer signs (see onSignedAfterManualPayment).
 */
export const markQuotePaidManually = webMethod(Permissions.Admin, async (quoteId, input = {}, actorName) => {
    try {
    const quote = await wixData.get('Quotes', quoteId, SA);
    if (!quote) throw new Error('NOT_FOUND:ההצעה לא נמצאה.');
    if (!['draft', 'sent', 'viewed', 'signed'].includes(quote.status)) throw new Error('VALIDATION:ניתן לסמן כשולמה רק הצעה שהוכנה לשליחה ואינה בוטלה או פגה.');
    const note = String(input.note || '').trim().slice(0, 1000);
    if (note.length < 3) throw new Error('VALIDATION:יש לפרט כיצד ובאיזה אופן בוצע התשלום.');
    const remaining = Math.round(((Number(quote.totalAmount) || 0) - (Number(quote.paidAmount) || 0)) * 100) / 100;
    if (!(remaining > 0)) throw new Error('VALIDATION:ההצעה כבר שולמה במלואה.');

    const actor = await getActor(actorName);
    const stage = Number(quote.paidAmount) > 0 ? 'balance' : 'full';
    const pendingBank = await wixData.query('QuotePayments').eq('quoteId', quoteId).eq('method', 'bank_transfer').eq('status', 'pending').find(SA);
    await Promise.all(pendingBank.items.map((r) => wixData.update('QuotePayments', { ...r, status: 'rejected', approvedBy: actor.name || actor.userId }, SA)));
    const row = await wixData.insert('QuotePayments', {
        quoteId, wixPaymentId: `manual:${quoteId}:${Date.now()}`, stage, amount: remaining, method: 'manual',
        status: 'paid', paidAt: new Date(), approvedBy: actor.name || actor.userId,
    }, SA);
    const updated = await recomputePaymentState(quoteId);
    const signed = updated?.status === 'signed';
    const notifyEmail = input.notifyEmail === true;
    const notifyWhatsapp = input.notifyWhatsapp === true;
    const calendarNow = signed ? true : input.calendarNow !== false; // signed quotes always go to the calendar now
    await writeQuoteLog(quoteId, 'manual_paid', { note, amount: remaining, stage, signed, notifyEmail, notifyWhatsapp, calendarNow }, actor);
    await onQuotePaid(quoteId, row, { skipCalendar: !calendarNow, customer: { email: signed && notifyEmail, whatsapp: signed && notifyWhatsapp } });
    return { quote: await wixData.get('Quotes', quoteId, SA), signed };
    } catch (err) { return quoteError(err); }
});

export const syncQuoteLeads = webMethod(Permissions.Admin, async (actorName) => {
    try {
    const summary = await backfillQuoteLeads();
    return { summary, by: (await getActor(actorName)).name };
    } catch (err) { return quoteError(err); }
});
