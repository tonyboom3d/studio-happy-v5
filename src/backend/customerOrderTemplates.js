/**
 * Customer-facing WhatsApp templates (ManyChat / Meta).
 * Production messages are sent from ManyChat flows — these strings are the
 * canonical copy for Meta template approval, flow setup, and CMS preview rows.
 *
 * Pre-workshop reminder: manychatService.jsw → sendWorkshopReminderManyChat
 * (notification_type = workshop_reminder), scheduled by workshopReminders.js.
 */

export const WORKSHOP_REMINDER_META_NAME = 'workshop_reminder_48h';
export const WORKSHOP_REMINDER_NOTIFICATION_TYPE = 'workshop_reminder';

/** Meta WhatsApp template body — variables {{1}}…{{6}} only in the approved template. */
export const WORKSHOP_REMINDER_META_BODY = `שלום {{1}},
תזכורת לסדנת {{2}}.

תאריך: {{3}}
שעה: {{4}}
משתתפים: {{5}}
{{6}}

כתובת: הדובדבן 7, קריית אונו, קומה 5
בסרטון למעלה יש הסבר קצר איך מגיעים לסטודיו.

לשאלות ניתן ללחוץ על כפתור "שירות לקוחות" למטה.

נתראה בסדנה.`;

/**
 * Maps Meta template variables → ManyChat custom field names (set in
 * sendWorkshopReminderManyChat via buildOrderCustomFields).
 */
export const WORKSHOP_REMINDER_META_TO_MANYCHAT = [
    { metaVar: 1, manyChatField: 'organizer_name', label: 'שם מזמין/ה' },
    { metaVar: 2, manyChatField: 'workshop_name', label: 'סוג סדנה' },
    { metaVar: 3, manyChatField: 'workshop_date', label: 'תאריך' },
    { metaVar: 4, manyChatField: 'workshop_time', label: 'שעה' },
    { metaVar: 5, manyChatField: 'participants_line', label: 'משתתפים' },
    { metaVar: 6, manyChatField: 'items_line', label: 'שטיחים / נרות / קרמיקה' },
];

/** Example values for Meta template review (submit one set per workshop type if asked). */
export const WORKSHOP_REMINDER_META_SAMPLES = {
    tufting: {
        1: 'נועה',
        2: 'טאפטינג',
        3: 'יום חמישי, 25 בספטמבר 2026 בשעה 18:00',
        4: '18:00',
        5: '2 מבוגרים + 1 ילדים',
        6: 'שטיחים: 2',
    },
    candles: {
        1: 'דני',
        2: 'סדנת נרות',
        3: 'יום שישי, 26 בספטמבר 2026 בשעה 10:00',
        4: '10:00',
        5: '2 מבוגרים',
        6: 'נרות: 4',
    },
    ceramics: {
        1: 'מיכל',
        2: 'סדנת קרמיקה',
        3: 'יום שבת, 27 בספטמבר 2026 בשעה 11:00',
        4: '11:00',
        5: '3',
        6: 'כלי קרמיקה: 3',
    },
};

/**
 * ManyChat custom-field names (must match MC_FIELDS in manychatService.jsw).
 * Use this version when wiring the flow / CMS preview. In the Meta-approved
 * WhatsApp template body, replace each named token with {{1}}…{{6}} per
 * WORKSHOP_REMINDER_META_TO_MANYCHAT.
 */
export const WORKSHOP_REMINDER_NAMED_BODY = `שלום {{organizer_name}},
תזכורת לסדנת {{workshop_name}}.

תאריך: {{workshop_date}}
שעה: {{workshop_time}}
משתתפים: {{participants_line}}
{{items_line}}

כתובת: הדובדבן 7, קריית אונו, קומה 5
בסרטון למעלה יש הסבר קצר איך מגיעים לסטודיו.

לשאלות ניתן ללחוץ על כפתור "שירות לקוחות" למטה.

נתראה בסדנה.`;

/** @deprecated alias — use WORKSHOP_REMINDER_NAMED_BODY */
export const WORKSHOP_REMINDER_PREVIEW_BODY = WORKSHOP_REMINDER_NAMED_BODY;

/** Sample values keyed by ManyChat field name (for preview / tests). */
export const WORKSHOP_REMINDER_NAMED_SAMPLES = {
    tufting: {
        organizer_name: 'נועה',
        workshop_name: 'טאפטינג',
        workshop_date: 'יום חמישי, 25 בספטמבר 2026 בשעה 18:00',
        workshop_time: '18:00',
        participants_line: '2 מבוגרים + 1 ילדים',
        items_line: 'שטיחים: 2',
    },
    candles: {
        organizer_name: 'דני',
        workshop_name: 'סדנת נרות',
        workshop_date: 'יום שישי, 26 בספטמבר 2026 בשעה 10:00',
        workshop_time: '10:00',
        participants_line: '2 מבוגרים',
        items_line: 'נרות: 4',
    },
    ceramics: {
        organizer_name: 'מיכל',
        workshop_name: 'סדנת קרמיקה',
        workshop_date: 'יום שבת, 27 בספטמבר 2026 בשעה 11:00',
        workshop_time: '11:00',
        participants_line: '3',
        items_line: 'כלי קרמיקה: 3',
    },
};

export function renderWorkshopReminderPreview(vars = {}) {
    return String(WORKSHOP_REMINDER_NAMED_BODY).replace(/\{\{\s*(\w+)\s*\}\}/g, (_, key) => {
        const v = vars[key];
        return v === undefined || v === null ? '' : String(v);
    });
}

/** Filled reminder text using ManyChat field names (tufting / candles / ceramics). */
export function buildWorkshopReminderNamedExample(workshopType = 'tufting') {
    const vars = WORKSHOP_REMINDER_NAMED_SAMPLES[workshopType] || WORKSHOP_REMINDER_NAMED_SAMPLES.tufting;
    return renderWorkshopReminderPreview(vars);
}

/** Filled examples (copy into Meta “sample message” if needed). */
export function buildWorkshopReminderMetaExample(workshopType = 'tufting') {
    const s = WORKSHOP_REMINDER_META_SAMPLES[workshopType] || WORKSHOP_REMINDER_META_SAMPLES.tufting;
    return String(WORKSHOP_REMINDER_META_BODY)
        .replace(/\{\{1\}\}/g, s[1])
        .replace(/\{\{2\}\}/g, s[2])
        .replace(/\{\{3\}\}/g, s[3])
        .replace(/\{\{4\}\}/g, s[4])
        .replace(/\{\{5\}\}/g, s[5])
        .replace(/\{\{6\}\}/g, s[6]);
}

/**
 * Self check-in hurry reminder — sent from checkin/checkinReminders.js via
 * sendCheckinReminderManyChat (notification_type = checkin_reminder) when a
 * paid customer is within ±10 minutes of workshop start and has not checked in.
 *
 * Paste CHECKIN_REMINDER_META_BODY into Meta/ManyChat as a Utility template
 * named CHECKIN_REMINDER_META_NAME, map {{1}}–{{3}} per
 * CHECKIN_REMINDER_META_TO_MANYCHAT, then put the flow namespace into
 * CHECKIN_REMINDER_FLOW_NS in manychatService.jsw.
 */
export const CHECKIN_REMINDER_META_NAME = 'checkin_hurry';
export const CHECKIN_REMINDER_NOTIFICATION_TYPE = 'checkin_reminder';

export const CHECKIN_REMINDER_META_BODY = `היי {{1}}, הסדנה שלך מתחילה עכשיו.

{{2}} בשעה {{3}}

עדיין לא ביצעת צ'ק-אין. גשו לסטודיו וסרקו את קוד ה-QR בכניסה כדי להירשם.

כתובת: הדובדבן 7, קריית אונו, קומה 5`;

export const CHECKIN_REMINDER_META_TO_MANYCHAT = [
    { metaVar: 1, manyChatField: 'organizer_name', label: 'שם מזמין/ה' },
    { metaVar: 2, manyChatField: 'workshop_name', label: 'סוג סדנה' },
    { metaVar: 3, manyChatField: 'workshop_time', label: 'שעה' },
];

export const CHECKIN_REMINDER_META_SAMPLES = {
    1: 'נועה',
    2: 'טאפטינג',
    3: '18:00',
};

export const CHECKIN_REMINDER_NAMED_BODY = `היי {{organizer_name}}, הסדנה שלך מתחילה עכשיו.

{{workshop_name}} בשעה {{workshop_time}}

עדיין לא ביצעת צ'ק-אין. גשו לסטודיו וסרקו את קוד ה-QR בכניסה כדי להירשם.

כתובת: הדובדבן 7, קריית אונו, קומה 5`;

/**
 * "מוכן לאיסוף" (ready-for-pickup) notice — sent from the order dashboard
 * (see pickupService.web.js → sendPickupReadyManyChat, notification_type =
 * pickup_ready) when staff mark one or more items of an order ready. One
 * message covers every item marked ready in that action.
 */
export const PICKUP_READY_META_NAME = 'pickup_ready';
export const PICKUP_READY_NOTIFICATION_TYPE = 'pickup_ready';
export const PICKUP_READY_DEADLINE_DAYS = 15;

/**
 * Meta WhatsApp template body — variables {{1}}…{{2}} only in the approved
 * template. The "תיאום איסוף" button is a template Quick Reply / CTA button
 * (configured in Meta/ManyChat), not part of the body text.
 */
export const PICKUP_READY_META_BODY = `היי {{1}} 🎉
הפריטים שלך מוכנים לאיסוף בסטודיו!

מוכן לאיסוף: {{2}}

לתיאום מועד האיסוף לחצו על הכפתור "תיאום איסוף" למטה 🤍

חשוב לדעת: פריט שלא ייאסף תוך 15 ימים מהודעה זו יתרם, ימוחזר או ייזרק.`;

/** Maps Meta template variables → ManyChat custom field names. */
export const PICKUP_READY_META_TO_MANYCHAT = [
    { metaVar: 1, manyChatField: 'organizer_name', label: 'שם מזמין/ה' },
    { metaVar: 2, manyChatField: 'pickup_items_line', label: 'פריטים מוכנים לאיסוף' },
];

/** Example values for Meta template review. */
export const PICKUP_READY_META_SAMPLES = {
    tufting: { 1: 'נועה', 2: 'שטיח 1, שטיח 2' },
    ceramics: { 1: 'מיכל', 2: 'כלי קרמיקה 1' },
};

/**
 * Extra sketch added to a pickup the customer already booked.
 * Flow content20260826091942_789880, condition notification_type = pickup_item_added.
 * Button is a URL to {{pickup_link}}, not "תיאום איסוף".
 */
export const PICKUP_ITEM_ADDED_NOTIFICATION_TYPE = 'pickup_item_added';
export const PICKUP_ITEM_ADDED_META_BODY = `היי {{1}} 🎨
נוספה סקיצה לאיסוף שכבר קבעת.

סקיצה שנוספה: {{2}}
מועד האיסוף שנקבע: {{3}}

אין צורך לבחור מועד חדש. הסקיצה מחכה לך באותו איסוף.`;
export const PICKUP_ITEM_ADDED_META_TO_MANYCHAT = [
    { metaVar: 1, manyChatField: 'organizer_name', label: 'שם מזמין/ה' },
    { metaVar: 2, manyChatField: 'pickup_items_line', label: 'סקיצה שנוספה' },
    { metaVar: 3, manyChatField: 'pickup_slot_label', label: 'מועד האיסוף' },
];

/**
 * ManyChat custom-field names (must match MC_FIELDS in manychatService.jsw).
 * Use this version when wiring the flow / CMS preview. In the Meta-approved
 * WhatsApp template body, replace each named token with {{1}}…{{2}} per
 * PICKUP_READY_META_TO_MANYCHAT.
 */
export const PICKUP_READY_NAMED_BODY = `היי {{organizer_name}} 🎉
הפריטים שלך מוכנים לאיסוף בסטודיו!

מוכן לאיסוף: {{pickup_items_line}}

לתיאום מועד האיסוף לחצו על הכפתור "תיאום איסוף" למטה 🤍

חשוב לדעת: פריט שלא ייאסף תוך 15 ימים מהודעה זו יתרם, ימוחזר או ייזרק.`;

/** Sample values keyed by ManyChat field name (for preview / tests). */
export const PICKUP_READY_NAMED_SAMPLES = {
    tufting: { organizer_name: 'נועה', pickup_items_line: 'שטיח 1, שטיח 2' },
    ceramics: { organizer_name: 'מיכל', pickup_items_line: 'כלי קרמיקה 1' },
};

export function renderPickupReadyPreview(vars = {}) {
    return String(PICKUP_READY_NAMED_BODY).replace(/\{\{\s*(\w+)\s*\}\}/g, (_, key) => {
        const v = vars[key];
        return v === undefined || v === null ? '' : String(v);
    });
}

/** Filled pickup-ready text using ManyChat field names (tufting / ceramics). */
export function buildPickupReadyNamedExample(workshopType = 'tufting') {
    const vars = PICKUP_READY_NAMED_SAMPLES[workshopType] || PICKUP_READY_NAMED_SAMPLES.tufting;
    return renderPickupReadyPreview(vars);
}

/** Filled examples (copy into Meta “sample message” if needed). */
export function buildPickupReadyMetaExample(workshopType = 'tufting') {
    const s = PICKUP_READY_META_SAMPLES[workshopType] || PICKUP_READY_META_SAMPLES.tufting;
    return String(PICKUP_READY_META_BODY)
        .replace(/\{\{1\}\}/g, s[1])
        .replace(/\{\{2\}\}/g, s[2]);
}
