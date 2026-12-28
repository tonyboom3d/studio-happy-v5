/**
 * orderUtils.js — small, pure/sync helpers shared by bookingService.web.js
 * and orderReconciliation.js. No wix-data / network calls here, so both
 * modules can import from this one without creating a circular dependency
 * between them.
 */

export function normalizeIsraeliPhone(phone) {
    if (!phone) return '';
    let digits = String(phone).replace(/\D/g, '');
    if (!digits) return '';

    // Handles 05…, 972…, 00972… and 97205…
    digits = digits.replace(/^0+/, '').replace(/^9720*/, '');
    if (!digits) return '';

    return '+972' + digits;
}

/** Amount actually paid: a paid order closed at ₪0 stays 0; unpaid orders fall back to the list price. */
export function paidAmountOf(order) {
    const paid = order?.paidTotal;
    if (order?.status === 'paid' && paid != null && paid !== '') return Number(paid) || 0;
    return Number(paid) || Number(order?.basePrice) || 0;
}

/** Israeli local display/storage format — always starts with 0 (e.g. 0523813929). */
export function formatIsraeliPhoneLocal(phone) {
    const e164 = normalizeIsraeliPhone(phone);
    if (!e164) return '';
    const digits = e164.replace(/\D/g, '');
    if (digits.startsWith('972') && digits.length > 3) {
        return '0' + digits.slice(3);
    }
    if (digits.startsWith('0')) return digits;
    return digits ? '0' + digits : '';
}

export function getPhoneLookupVariants(phone) {
    if (!phone) return [];
    const raw = String(phone).trim();
    const digits = raw.replace(/\D/g, '');
    const variants = new Set([raw, digits]);
    if (digits.startsWith('972') && digits.length > 3) {
        variants.add('0' + digits.slice(3));
        variants.add('+' + digits);
    }
    if (digits.startsWith('0') && digits.length > 1) {
        variants.add('+972' + digits.slice(1));
        variants.add('972' + digits.slice(1));
    }
    const normalized = normalizeIsraeliPhone(raw);
    if (normalized) {
        variants.add(normalized);
        variants.add(normalized.replace(/^\+/, ''));
    }
    return [...variants].filter(Boolean);
}

/** All string forms worth an exact-match CMS query (organizerPhone eq). */
export function getExpandedPhoneLookupVariants(phone) {
    const expanded = new Set();
    for (const variant of getPhoneLookupVariants(phone)) {
        expanded.add(variant);
        const norm = normalizeIsraeliPhone(variant);
        if (norm) {
            expanded.add(norm);
            expanded.add(norm.replace(/^\+/, ''));
        }
    }
    return [...expanded].filter(Boolean);
}

/** 9-digit Israeli mobile core (5XXXXXXXX) — for contains() fallback when stored with dashes/spaces. */
export function getIsraeliMobileCoreDigits(phone) {
    const normalized = normalizeIsraeliPhone(phone);
    if (!normalized) return '';
    const digits = normalized.replace(/\D/g, '');
    if (digits.startsWith('972') && digits.length >= 12) {
        return digits.slice(3);
    }
    return '';
}

/** True when stored and input phones are the same number in any common Israeli format. */
export function phonesMatch(storedPhone, inputPhone) {
    if (!inputPhone) return true;
    if (!storedPhone) return false;
    const storedVariants = new Set(
        getPhoneLookupVariants(storedPhone).flatMap((v) => [v, normalizeIsraeliPhone(v)].filter(Boolean))
    );
    return getPhoneLookupVariants(inputPhone).some(
        (v) => storedVariants.has(v) || storedVariants.has(normalizeIsraeliPhone(v))
    );
}

export function orderContainsBookingId(order, bookingId) {
    if (!order || !bookingId) return false;
    const ids = order.bookingIds;
    if (Array.isArray(ids)) return ids.includes(bookingId);
    if (typeof ids === 'string') return ids === bookingId || ids.includes(bookingId);
    if (order.bookingId === bookingId) return true;
    return false;
}

export function extractBookingIdsFromEcomOrder(ecomOrder) {
    const ids = new Set();
    for (const item of ecomOrder?.lineItems || []) {
        if (item.productId) ids.add(item.productId);
        if (item.catalogReference?.catalogItemId) ids.add(item.catalogReference.catalogItemId);
    }
    return [...ids];
}

// Candidate titles for the custom "organizer notes" checkout field, matched
// case-insensitively against order.customFields[].title. Titles are
// configured by the business owner in Checkout settings (Info Collection >
// Custom Fields), so we match on a few likely variants rather than a fixed
// key — customFields has no stable id, only a free-text title.
const ORGANIZER_NOTES_TITLE_CANDIDATES = [
    'organizer_notes',
    'organizer notes',
    'הוסיפו הודעה אישית',
    'הודעה אישית',
    'הערות',
    'הערה',
];

export function extractOrganizerNotesFromEcomOrder(ecomOrder) {
    const fields = ecomOrder?.customFields;
    if (!Array.isArray(fields) || fields.length === 0) return '';

    const match = fields.find((f) => {
        const title = (f?.title || '').trim().toLowerCase();
        return ORGANIZER_NOTES_TITLE_CANDIDATES.some((c) => title === c.toLowerCase());
    }) || fields[0]; // fall back to the first custom field if no title matches

    const value = match?.value;
    if (value == null) return '';
    return typeof value === 'string' ? value : String(value);
}

/**
 * Robust buyer-contact extraction across every shape a Wix eCom order can
 * take. This is the fix for the #1 cause of missing name/email/phone on
 * WorkshopOrders: `buyerInfo` alone is frequently sparse (sometimes just
 * `{ contactId, email, visitorId }`), while the actual first/last name and
 * phone usually live under `billingInfo.contactDetails` (checkout form) or
 * `recipientInfo.contactDetails` (no-shipping orders). Merging every source
 * means a missing field in one place doesn't blank out the whole record.
 */
export function extractBuyerContact(ecomOrder) {
    const buyerInfo = ecomOrder?.buyerInfo || {};
    const billing = ecomOrder?.billingInfo?.contactDetails || ecomOrder?.billingInfo || {};
    const recipient = ecomOrder?.recipientInfo?.contactDetails || {};
    const shipping = ecomOrder?.shippingInfo?.logistics?.shippingDestination?.contactDetails || {};

    const firstName = buyerInfo.firstName || billing.firstName || recipient.firstName || shipping.firstName || '';
    const lastName = buyerInfo.lastName || billing.lastName || recipient.lastName || shipping.lastName || '';
    const email = buyerInfo.email || billing.email || recipient.email || '';
    const phone = buyerInfo.phone || billing.phone || recipient.phone || shipping.phone || '';

    return { firstName, lastName, email, phone, fullName: `${firstName} ${lastName}`.trim() };
}

/** True for order payment states that should be treated as "paid" for reconciliation purposes. */
export function isEcomOrderPaid(ecomOrder) {
    const status = ecomOrder?.paymentStatus;
    return status === 'PAID' || status === 'PARTIALLY_PAID';
}
