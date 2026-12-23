// Quote preparation: token, number, defaults, validation. Used by quotesAdmin.web.js.
import wixData from 'wix-data';
import crypto from 'crypto';
import { getQuoteSettings } from 'backend/quoteCore.js';
import { computeAmounts } from 'backend/quotePricing.js';
import { buildTemplateHtml, DEFAULT_TEMPLATE_FIELDS } from 'backend/quoteTemplates.js';
import { netDays, netDueDate, isCustomDue } from 'public/custom-elements/quote-terms/netTerms.js';

const SA = { suppressAuth: true, suppressHooks: true };
const DAY = 24 * 3600 * 1000;

export const newPublicToken = () => crypto.randomBytes(32).toString('base64url');

async function allocateQuoteNumber() {
    const s = await getQuoteSettings();
    if (!s) throw new Error('NOT_FOUND:שורת ההגדרות לא נמצאה.');
    const next = (Number(s.lastQuoteNumber) || 1000) + 1;
    await wixData.update('QuoteSettings', { ...s, lastQuoteNumber: next }, SA);
    return next;
}

/** Rewrites the stored total of an unpaid open quote to workshop × children + add-ons. */
export async function refreshOpenAmounts(quote) {
    if (!quote || !['draft', 'sent', 'viewed'].includes(quote.status)) return quote;
    if (Number(quote.paidAmount) > 0) return quote;
    const amounts = computeAmounts(quote);
    if (amounts.error) return quote;
    const { error, ...fields } = amounts;
    const same = Number(fields.totalAmount) === Number(quote.totalAmount)
        && Number(fields.depositAmount) === Number(quote.depositAmount)
        && Number(fields.balanceAmount) === Number(quote.balanceAmount);
    if (same) return quote;
    return wixData.update('Quotes', { ...quote, ...fields }, SA);
}

/** Fills defaults, validates and returns the fields to persist. Throws VALIDATION:*. */
export async function buildPreparedFields(quote, templateId) {
    const s = await getQuoteSettings();
    const f = {};
    const eventDate = quote.eventDate ? new Date(quote.eventDate) : null;
    if (!eventDate) throw new Error('VALIDATION:חסר תאריך אירוע.');
    if (eventDate.getTime() < Date.now() - DAY) throw new Error('VALIDATION:תאריך האירוע עבר.');
    if (!quote.customerName) throw new Error('VALIDATION:חסר שם לקוח.');
    if (!quote.customerPhone && !quote.customerEmail) throw new Error('VALIDATION:חסר טלפון או מייל ללקוח.');
    if (!quote.eventStartTime || !quote.eventEndTime) throw new Error('VALIDATION:חסרות שעות לאירוע.');
    if (quote.eventStartTime >= quote.eventEndTime) throw new Error('VALIDATION:שעת הסיום חייבת להיות אחרי שעת ההתחלה.');
    if (!quote.allowOnlinePayment && !quote.allowBankTransfer) throw new Error('VALIDATION:יש לאפשר לפחות קבוצת תשלום אחת.');

    const amounts = computeAmounts(quote);
    if (amounts.error) throw new Error(`VALIDATION:${amounts.error}`);
    if (!(amounts.totalAmount > 0)) throw new Error('VALIDATION:הסכום הכולל חייב להיות גדול מ-0.');
    const { error, ...amountFields } = amounts;
    Object.assign(f, amountFields);

    f.expiresAt = quote.expiresAt ? new Date(quote.expiresAt)
        : new Date(Math.min(Date.now() + (Number(s?.defaultExpiryDays) || 7) * DAY, eventDate.getTime()));
    const net = netDays(quote);
    const custom = isCustomDue(quote);
    if (custom && !quote.balanceDueDate && !(amounts.depositAmount > 0 && amounts.balanceAmount > 0)) throw new Error('VALIDATION:יש לבחור תאריך תשלום.');
    f.balanceDueDate = net ? netDueDate(eventDate, net)
        : quote.balanceDueDate ? new Date(quote.balanceDueDate)
        : new Date(eventDate.getTime() - (Number(s?.defaultBalanceDaysBeforeEvent) || 0) * DAY);
    if (f.expiresAt > eventDate) throw new Error('VALIDATION:תוקף ההצעה חייב להיות לפני תאריך האירוע.');
    if (!net && !custom && f.balanceDueDate > eventDate) throw new Error('VALIDATION:מועד תשלום היתרה חייב להיות עד תאריך האירוע.');

    if (!quote.publicToken) f.publicToken = newPublicToken();
    if (!quote.quoteNumber) f.quoteNumber = await allocateQuoteNumber();
    f.templateId = templateId;
    f.status = 'draft';
    return f;
}

const SITE_ORIGIN = 'https://www.studiohappy.art';

export async function buildQuoteUrl(publicToken) {
    const s = await getQuoteSettings();
    const base = String(s?.quotePageUrl || '').trim().replace(/\/+$/, '');
    if (!base) throw new Error('VALIDATION:לא הוגדר quotePageUrl בהגדרות.');
    const abs = /^https?:\/\//i.test(base) ? base : `${SITE_ORIGIN}${base.startsWith('/') ? '' : '/'}${base}`;
    return `${abs}?id=${encodeURIComponent(publicToken)}`;
}

/** Per-quote override wins; otherwise the shared template body. */
export function quoteTemplateHtml(quote, tpl) {
    const custom = String(quote?.templateBodyHtml || '').trim();
    return custom || tpl?.bodyHtml || '';
}

export async function resolveTemplate(templateId, eventType) {
    if (templateId) {
        const t = await wixData.get('QuoteTemplates', templateId, SA);
        if (t && t.active !== false) return t;
    }
    const byType = await wixData.query('QuoteTemplates').eq('active', true).eq('isDefault', true).eq('eventType', eventType).limit(1).find(SA);
    if (byType.items[0]) return byType.items[0];
    const any = await wixData.query('QuoteTemplates').eq('active', true).eq('isDefault', true).limit(1).find(SA);
    if (any.items[0]) return any.items[0];
    // No default marked: use any active template of this type, then any active one.
    const typed = await wixData.query('QuoteTemplates').eq('active', true).eq('eventType', eventType).limit(1).find(SA);
    if (typed.items[0]) return typed.items[0];
    const anyActive = await wixData.query('QuoteTemplates').eq('active', true).limit(1).find(SA);
    if (anyActive.items[0]) return anyActive.items[0];
    // Nothing exists: create the built-in default so preparing never blocks.
    return wixData.insert('QuoteTemplates', {
        name: 'תבנית ברירת מחדל',
        eventType: eventType === 'birthday' ? 'birthday' : 'event',
        isDefault: true,
        active: true,
        bodyHtml: buildTemplateHtml({ title: 'הצעת מחיר', fields: DEFAULT_TEMPLATE_FIELDS }),
    }, SA);
}
