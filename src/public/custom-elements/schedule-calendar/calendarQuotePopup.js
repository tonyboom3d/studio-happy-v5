/** Full private-event details, one card at a time. */
import { fmtDayLong, ilParts } from './calendarLayout.js';
import { findEvent } from './calendarStore.js';
import { esc } from './calendarViews.js';
import { dutiesEmoji, staffEmoji, namedDuties } from '../quote-duties/staffDuties.js';

const CARDS = ['האירוע', 'הלקוח', 'המיקום', 'צוות ותוספות', 'תשלום והערות'];
const STATUS = { lead: 'ליד', draft: 'טיוטה', sent: 'נשלחה', viewed: 'נצפתה', signed: 'נחתמה', expired: 'פגה', cancelled: 'בוטלה' };
const PAY = { unpaid: 'לא שולם', deposit_paid: 'שולמה מקדמה', paid_full: 'שולם במלואו', awaiting_transfer_approval: 'אסמכתא לאישור' };
const SIG = { pending: 'ממתין', signed: 'נחתם' };
const METHOD = { online: 'אונליין', bank_transfer: 'העברה בנקאית', manual: 'סומן ידנית' };
const VENUE = { home: 'בית פרטי', building: 'בניין', office: 'משרד' };

const money = (n) => `₪${(Number(n) || 0).toLocaleString('he-IL')}`;
const phone = (p) => {
    const d = String(p || '').replace(/\D/g, '');
    return d.startsWith('972') ? `0${d.slice(3)}` : (p || '');
};

function rows(pairs) {
    return pairs.filter(([, v]) => v !== '' && v != null).map(([k, v]) =>
        `<div class="sc-qp-row"><span>${esc(k)}</span><b>${v}</b></div>`).join('') || '<div class="sc-empty">אין פרטים</div>';
}

function cardBody(cal, ev, card) {
    const q = ev.quote;
    const d = q.details || {};
    const time = ev.start ? `${ilParts(ev.start).hm}${ev.end ? `–${ilParts(ev.end).hm}` : ''}` : '';
    if (card === 0) {
        return rows([
            ['סוג', esc(d.eventType)],
            ['מספר הצעה', d.quoteNumber ? esc(`#${d.quoteNumber}`) : ''],
            ['תאריך', esc(fmtDayLong(ev.dateKey))],
            ['שעה', time ? `<span dir="ltr">${esc(time)}</span>` : ''],
            ['סדנה', esc(q.workshop || '')],
            ['הערות סדנה', q.rugSize ? esc(`גודל שטיח: ${q.rugSize.replace('x', '×')} ס״מ`) : ''],
            ['מתכונת', d.workshopClosed ? 'סדנה סגורה' : 'סדנה פתוחה'],
            ['ילדים', String(q.children || 0)],
            ['מלווים', String(q.adults || 0)],
            ['מדריכים נדרשים', q.required ? String(q.required) : ''],
            ['סטטוס', esc(STATUS[d.status] || d.status || '')],
        ]);
    }
    if (card === 1) {
        const tel = phone(d.customerPhone);
        return rows([
            ['שם', esc(d.customerName)],
            ['טלפון', tel ? `<a href="tel:${esc(tel)}">${esc(tel)}</a>` : ''],
            ['אימייל', d.customerEmail ? `<a href="mailto:${esc(d.customerEmail)}">${esc(d.customerEmail)}</a>` : ''],
            ['חברה', esc(d.companyName)],
            ['תפקיד', esc(d.companyRole)],
            ['הערות לקוח', esc(q.customerNotes)],
        ]);
    }
    if (card === 2) {
        return rows([
            ['מיקום', q.outside ? 'מחוץ לסטודיו' : 'בסטודיו'],
            ['סוג מקום', esc(VENUE[d.venueType] || '')],
            ['כתובת', esc(d.eventAddress || d.eventLocation || q.address)],
            ['דירה / משרד', esc(d.venueApartment)],
            ['קומה', esc(d.venueFloor)],
            ['הערות לכתובת', esc(d.venueNotes || q.notes)],
            ['איש קשר', esc(q.contactName)],
            ['טלפון איש קשר', q.contactPhone ? `<a href="tel:${esc(q.contactPhone)}">${esc(q.contactPhone)}</a>` : ''],
        ]);
    }
    if (card === 3) {
        const names = Object.fromEntries(cal.cache.employees.map((e) => [e.id, e.displayName]));
        const staff = ev.assignedIds.map((id) => {
            const name = names[id] || 'עובד/ת';
            const emoji = staffEmoji(ev.duties, id);
            return `<div class="sc-qp-row"><span>${esc(name)}</span><b>${esc(emoji || '—')}</b></div>`;
        }).join('') || '<div class="sc-empty">אין צוות משובץ</div>';
        const extras = (d.extras || []).map((x) => `<div class="sc-qp-row"><span>${esc(`${x.emoji} ${x.title}`.trim())}</span></div>`).join('')
            || '<div class="sc-empty">אין תוספות</div>';
        const duties = namedDuties(ev.duties, names).map((x) =>
            `<div class="sc-qp-row"><span>${esc(`${x.emoji} ${x.title}`.trim())}</span><b>${esc(x.names.join(', ') || 'לא שובץ')}</b></div>`).join('');
        return `<h4>צוות</h4>${staff}<h4>תוספות</h4>${extras}${duties ? `<h4>מי עושה מה</h4>${duties}` : ''}`;
    }
    return rows([
        ['סה״כ', money(d.totalAmount)],
        ['מקדמה', d.depositAmount ? money(d.depositAmount) : ''],
        ['יתרה', money(d.balanceAmount)],
        ['שולם', money(d.paidAmount)],
        ['תשלום', esc(PAY[d.paymentStatus] || d.paymentStatus || '')],
        ['חתימה', esc(SIG[d.signatureStatus] || d.signatureStatus || '')],
        ['אמצעי תשלום', esc(METHOD[d.paymentMethod] || '')],
        ['הערות פנימיות', esc(q.quoteNotes)],
        ['מוצג לעובדים', q.notesVisible ? 'כן' : 'לא'],
    ]);
}

export function renderQuotePopup(cal) {
    const pop = cal.quotePopup;
    if (!pop) return '';
    const ev = findEvent(cal, pop.dateKey, pop.typeId, pop.start);
    if (!ev?.quote) return '';
    const card = Math.min(Math.max(pop.card || 0, 0), CARDS.length - 1);
    const dots = CARDS.map((label, i) =>
        `<button type="button" class="sc-qp-dot ${i === card ? 'on' : ''}" data-action="cal-quote-card" data-card="${i}" aria-label="${esc(label)}"></button>`).join('');
    return `<div class="sc-quote-pop" data-action="cal-quote-pop-close" role="dialog" aria-label="פרטי האירוע">
        <div class="sc-quote-pop-card" data-action="cal-quote-pop-hold">
            <div class="sc-qp-head">
                <div>
                    <div class="sc-qp-kicker">${esc(CARDS[card])} · ${card + 1}/${CARDS.length}</div>
                    <h3>${esc(dutiesEmoji(ev.duties))} ${esc(ev.name)}</h3>
                </div>
                <button type="button" class="sc-icon-btn" data-action="cal-quote-pop-close" aria-label="סגירה">✕</button>
            </div>
            <div class="sc-qp-body">${cardBody(cal, ev, card)}</div>
            <div class="sc-qp-nav">
                <button type="button" class="sc-btn sm" data-action="cal-quote-card-prev" ${card === 0 ? 'disabled' : ''}>הקודם</button>
                <div class="sc-qp-dots">${dots}</div>
                <button type="button" class="sc-btn sm" data-action="cal-quote-card-next" ${card === CARDS.length - 1 ? 'disabled' : ''}>הבא</button>
            </div>
        </div>
    </div>`;
}

export const QUOTE_POPUP_CARDS = CARDS.length;
