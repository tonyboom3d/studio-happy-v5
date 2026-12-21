/**
 * workshopServiceIds.js — shared Wix Bookings service-ID map, used by
 * http-functions.js (ManyChat availableDates) and orderLookupService.js
 * (order identification). Single source of truth to avoid drift between
 * the two.
 *
 * tufting / candles / ceramics / charms / jewelry get a WorkshopOrders CMS record
 * when booked through the custom order flow. Historical charms / jewelry bookings
 * without a CMS row still resolve through the booking-only lookup path.
 */

export const WORKSHOP_SERVICE_IDS = {
  tufting: [
    '22e86498-525e-4580-9c83-a4470b0c874d',
    '3406e74d-949b-44b0-a5cc-064548129c08',
    'c1c1e799-84a9-4847-adf6-2a34480c5bfe',
  ],
  candles: [
    'eb8fec0e-5d04-48a3-a795-e3e8051d07da',
    'f0f6e447-02d8-4808-80ba-3c380ce9eae8',
  ],
  charms: [
    '06714046-860f-4f2e-a7cd-2d1c118e5385',
    '19261a10-2de0-42dd-a241-ed2bdf960fc6',
  ],
  jewelry: [
    '7e695ead-0363-4ede-9519-c2649674d2d4',
    'e3190974-9abc-4c6f-970f-98dad6032553',
  ],
  ceramics: [
    'ad89914a-1845-48c6-804d-544cd17f179b',
    'e32fde41-610e-40b1-97d4-9debbe11f35e', // סדנת צביעה בקרמיקה סופ"ש
    '3a17b10a-0862-4b22-9480-2b5d7b0582cd', // סדנת צביעה בקרמיקה שישי
  ],
};

/** Extra candles service — its slots are offered only through 2026-10-29 (Israel). */
export const CANDLES_LIMITED_SERVICE_ID = '925f55fc-521d-43e7-a679-53d243e65268';
export const CANDLES_LIMITED_UNTIL_DATE = '2026-10-29';

/** Saturday candles tickets (שבת). Weekday candles tickets are Sun–Fri. */
export const CANDLES_SATURDAY_SERVICE_ID = 'eb8fec0e-5d04-48a3-a795-e3e8051d07da';
export const CANDLES_WEEKDAY_SERVICE_ID = 'f0f6e447-02d8-4808-80ba-3c380ce9eae8';

/** Halloween candles — shown on these Israel dates together with the regular candles sessions. */
export const CANDLES_HALLOWEEN_SERVICE_ID = 'fd10d533-734f-4ef8-a69b-c8dad0dbf23d';
export const CANDLES_HALLOWEEN_DATES = ['2026-10-31', '2026-11-01'];
export const CANDLES_HALLOWEEN_LAST_DATE = '2026-11-01';

export const ALL_CANDLES_SERVICE_IDS = [
  ...WORKSHOP_SERVICE_IDS.candles,
  CANDLES_LIMITED_SERVICE_ID,
  CANDLES_HALLOWEEN_SERVICE_ID,
];

/** Tufting-only price for a single calendar day (Israel). Other dates keep service variants. */
export const TUFTING_DATE_PRICE_OVERRIDES = {
  '2026-10-27': { solo: 550, parentChild: 600 },
};

/**
 * One-off registration windows (Israel local time, no offset).
 * 27.10.2026 only — bookable until Monday 26.10.2026 18:00. Other days stay on the 48h rule.
 */
export const TUFTING_REGISTRATION_CUTOFFS = {
  '2026-10-27': '2026-10-26T18:00:00',
};

export function applyTuftingDatePricing(pricing, dateInput) {
  const key = israelDateKey(dateInput);
  const override = key && TUFTING_DATE_PRICE_OVERRIDES[key];
  if (!pricing || !override) return pricing;
  return {
    ...pricing,
    solo: override.solo,
    parentChild: override.parentChild,
    minPrice: override.solo,
    maxPrice: override.parentChild,
  };
}

function israelLocalToUtcMs(localIso) {
  const [datePart, timePart] = String(localIso).split('T');
  const [y, m, d] = datePart.split('-').map(Number);
  const [hh, mm, ss] = timePart.split(':').map(Number);
  const utcGuess = Date.UTC(y, m - 1, d, hh, mm || 0, ss || 0);
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Jerusalem',
    hourCycle: 'h23',
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
  }).formatToParts(new Date(utcGuess));
  const get = (t) => Number(parts.find((p) => p.type === t)?.value);
  const asUtc = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second'));
  return utcGuess - (asUtc - utcGuess);
}

/** Ms when online registration closes for this tufting session, or null if the 48h rule applies. */
export function tuftingRegistrationCutoffMs(startDate, serviceId) {
  if (serviceId && !WORKSHOP_SERVICE_IDS.tufting.includes(serviceId)) return null;
  const key = israelDateKey(startDate);
  const localIso = key && TUFTING_REGISTRATION_CUTOFFS[key];
  if (!localIso) return null;
  return israelLocalToUtcMs(localIso);
}

export function isTuftingRegistrationClosed(startDate, serviceId, nowMs = Date.now()) {
  const cutoff = tuftingRegistrationCutoffMs(startDate, serviceId);
  return cutoff != null && nowMs >= cutoff;
}

function israelDateKey(d) {
  const date = d instanceof Date ? d : new Date(d);
  if (Number.isNaN(date.getTime())) return '';
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jerusalem', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(date);
  const get = (t) => parts.find((p) => p.type === t)?.value;
  return `${get('year')}-${get('month')}-${get('day')}`;
}

export function isCandlesLimitedSlotAllowed(startDate) {
  const key = israelDateKey(startDate);
  return !!key && key <= CANDLES_LIMITED_UNTIL_DATE;
}

/** True when a date range still overlaps the limited-service window. */
export function shouldIncludeCandlesLimitedService(rangeStart) {
  const startKey = israelDateKey(rangeStart || new Date());
  return !!startKey && startKey <= CANDLES_LIMITED_UNTIL_DATE;
}

export function expandCandlesServiceIds(serviceIds, rangeStart) {
  const ids = (Array.isArray(serviceIds) ? [...serviceIds] : [])
    .filter((id) => id !== CANDLES_LIMITED_SERVICE_ID && id !== CANDLES_HALLOWEEN_SERVICE_ID);
  if (shouldIncludeCandlesLimitedService(rangeStart)) ids.push(CANDLES_LIMITED_SERVICE_ID);
  if (shouldIncludeCandlesHalloweenService(rangeStart)) ids.push(CANDLES_HALLOWEEN_SERVICE_ID);
  return ids;
}

export function shouldIncludeCandlesHalloweenService(rangeStart) {
  const startKey = israelDateKey(rangeStart || new Date());
  return !!startKey && startKey <= CANDLES_HALLOWEEN_LAST_DATE;
}

export function isCandlesHalloweenDate(startDate) {
  const key = israelDateKey(startDate);
  return !!key && CANDLES_HALLOWEEN_DATES.includes(key);
}

/** Ticket prices follow the regular candles service for that weekday (Saturday vs Sun–Fri). */
export function candlesPriceServiceIdForDate(dateInput) {
  const date = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (Number.isNaN(date.getTime())) return CANDLES_WEEKDAY_SERVICE_ID;
  const weekday = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Jerusalem', weekday: 'long',
  }).format(date).toUpperCase();
  return weekday === 'SATURDAY' ? CANDLES_SATURDAY_SERVICE_ID : CANDLES_WEEKDAY_SERVICE_ID;
}

export function filterCandlesLimitedSlots(slots) {
  return (slots || []).filter((slot) => {
    const sid = slot.serviceId || slot.originalSlot?.serviceId;
    if (sid !== CANDLES_LIMITED_SERVICE_ID) return true;
    const start = slot.start?.timestamp || slot.startDate || slot.originalSlot?.startDate;
    return isCandlesLimitedSlotAllowed(start);
  });
}

export function filterCandlesHalloweenSlots(slots) {
  return (slots || []).filter((slot) => {
    const sid = slot.serviceId || slot.originalSlot?.serviceId;
    const start = slot.start?.timestamp || slot.startDate || slot.originalSlot?.startDate;
    const halloweenDate = isCandlesHalloweenDate(start);
    if (sid === CANDLES_HALLOWEEN_SERVICE_ID) return halloweenDate;
    return true;
  });
}

/** Primary Wix Bookings service id for סדנת קרמיקה (promo coupons scope here). */
export const CERAMICS_SERVICE_ID = WORKSHOP_SERVICE_IDS.ceramics[0];

// Workshop types with no WorkshopOrders CMS record — booking-only lookup path.
export const BOOKING_ONLY_WORKSHOP_TYPES = ['charms', 'jewelry'];

export function getBookingOnlyServiceIds() {
  return BOOKING_ONLY_WORKSHOP_TYPES.flatMap((type) => WORKSHOP_SERVICE_IDS[type] || []);
}

export const WORKSHOP_TYPE_ALIASES = {
  tufting: 'tufting',
  'טאפטינג': 'tufting',
  candles: 'candles',
  'נרות': 'candles',
  charms: 'charms',
  "צ'ארמס": 'charms',
  'צארמס': 'charms',
  jewelry: 'jewelry',
  'תכשיטים': 'jewelry',
  ceramics: 'ceramics',
  'קרמיקה': 'ceramics',
};

export const WORKSHOP_TYPE_LABELS_HE = {
  tufting: 'טאפטינג',
  candles: 'נרות',
  ceramics: 'קרמיקה',
  charms: "צ'ארמס",
  jewelry: 'תכשיטים',
};

export function resolveWorkshopType(raw) {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return null;
  return WORKSHOP_TYPE_ALIASES[trimmed] || WORKSHOP_TYPE_ALIASES[trimmed.toLowerCase()] || null;
}

/** Canonical key (tufting, candles, …) — prefers serviceId over CMS text like "סדנה". */
export function resolveWorkshopTypeKey(rawType, serviceId) {
  const fromService = serviceId ? serviceIdToWorkshopType(serviceId) : null;
  if (fromService) return fromService;
  const trimmed = String(rawType || '').trim();
  if (!trimmed || trimmed === 'סדנה') return null;
  const fromAlias = resolveWorkshopType(trimmed);
  if (fromAlias) return fromAlias;
  for (const [key, label] of Object.entries(WORKSHOP_TYPE_LABELS_HE)) {
    if (trimmed === label) return key;
  }
  return null;
}

/** Query value for GET /_functions/availableDates (Hebrew label, same as ManyChat). */
export function toAvailableDatesWorkshopQuery(rawType, serviceId) {
  const key = resolveWorkshopTypeKey(rawType, serviceId);
  if (!key) return null;
  return WORKSHOP_TYPE_LABELS_HE[key] || key;
}

export function serviceIdToWorkshopType(serviceId) {
  if (ALL_CANDLES_SERVICE_IDS.includes(serviceId)) return 'candles';
  for (const [type, ids] of Object.entries(WORKSHOP_SERVICE_IDS)) {
    if (ids.includes(serviceId)) return type;
  }
  return null;
}
