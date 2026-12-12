/** Side drawers: workshop session (participants + staff) and day panel (staff + day settings). */
import { fmtDayLong, ilParts } from './calendarLayout.js';
import { calState, findEvent, empById, subFor, onVacation, vacationsOnDate, eventCapacity, coverageIssue, buildEvents } from './calendarStore.js';
import { colorForType } from './calendarColors.js';
import { esc, initials, dayFlags, eventStaffState } from './calendarViews.js';
import { renderAddCustomerPanel } from './calendarAddCustomer.js';
import {
    dayRows, submittedRows, sessionMatch, sessionAvailability, isOpenSub, slotLabel, slotChipHtml, dayRoster,
} from './calendarAvailability.js';

const WORK_TYPE_LABELS = { WORKSHOP: 'סדנה', OPENING: 'פתיחה', CLOSING: 'קיפול' };
export function groupsKey(dateKey, typeId, start) {
    return start ? `${dateKey}::${typeId}::${start}` : `${dateKey}::${typeId}`;
}

function drawerOpen(cal, label) {
    const x = cal.drawerX ? ` style="transform:translateX(${cal.drawerX}px)"` : '';
    return `<aside class="sc-drawer" role="dialog" aria-label="${esc(label)}"${x}>
        <div class="sc-dr-grip" data-sc-grip="1" title="גררו לצד כדי לראות את הלוח"><span></span></div>`;
}

function backBtn(cal) {
    const from = cal.drawer?.from;
    if (!from) return '';
    const label = from.kind === 'day' ? 'חזרה ליום' : 'חזרה לסדנה';
    return `<button type="button" class="sc-btn ghost sm sc-dr-back" data-action="cal-drawer-back">› ${label}</button>`;
}

function avatar(emp, fallback) {
    const name = emp?.displayName || fallback || '';
    return `<span class="sc-av" style="background:${esc(emp?.color || '#94a3b8')}">${esc(initials(name))}</span>`;
}

function timeText(ev) {
    if (!ev.start) return 'ללא שעה מוגדרת';
    return `${ilParts(ev.start).hm}${ev.end ? `–${ilParts(ev.end).hm}` : ''}`;
}

function hoursEditor(sub) {
    return `<div class="sc-inline">
        <span style="font-size:12px">שעות משמרת:</span>
        <input type="text" inputmode="numeric" maxlength="5" class="epa-time-input" id="scHoursStart" value="${esc(sub.startTime || '')}" placeholder="HH:MM">
        <span>–</span>
        <input type="text" inputmode="numeric" maxlength="5" class="epa-time-input" id="scHoursEnd" value="${esc(sub.endTime || '')}" placeholder="HH:MM">
        <button type="button" class="sc-btn primary sm" data-action="cal-save-hours" data-sub="${esc(sub.id)}" data-date="${esc(sub.date)}">שמירה</button>
        <button type="button" class="sc-btn sm" data-action="cal-hours-cancel">ביטול</button>
    </div>`;
}

function hoursLine(cal, dateKey, emp, sub) {
    const issue = coverageIssue(cal, dateKey, emp.id);
    const wt = sub?.workType && sub.workType !== 'WORKSHOP' ? ` · ${WORK_TYPE_LABELS[sub.workType] || ''}` : '';
    return `<div class="sc-row-sub">🕒 ${sub?.startTime ? `${esc(sub.startTime)}–${esc(sub.endTime)}` : 'ללא שעות'}${esc(wt)}</div>
        ${issue ? `<span class="sc-warn-note">⚠ ${esc(issue)}</span>` : ''}`;
}

// ---------------------------------------------------------------------------
// Session drawer
// ---------------------------------------------------------------------------

const shekel = (n) => `₪${Number(n || 0).toLocaleString('he-IL')}`;

function thumbs(items, label) {
    if (!items.length) return '';
    return `<div class="sc-gd-line"><span class="k">${label}</span><span class="sc-thumbs">${items.map(i => i.img
        ? `<button type="button" class="sc-thumb" data-action="cal-lightbox" data-img="${esc(i.img)}" title="${esc(i.caption || '')}"><img src="${esc(i.img)}" alt="" loading="lazy">${i.badge ? `<em>${esc(i.badge)}</em>` : ''}</button>`
        : `<span class="sc-thumb empty" title="${esc(i.caption || '')}">—</span>`).join('')}</span></div>`;
}

const fmtSize = (s) => String(s || '').replace(/x/i, '×');

/** "2 × 60×60 · 1 × 90×90" from the group's sketches; flags rugs whose sketch isn't chosen yet. */
function rugSizesText(g) {
    const counts = {};
    for (const s of g.sketches || []) {
        const k = fmtSize(s.size) || 'לא צוין';
        counts[k] = (counts[k] || 0) + 1;
    }
    const parts = Object.entries(counts).map(([size, n]) => `${n} × ${esc(size)}`);
    const pending = (g.rugCount || 0) - (g.sketches || []).length;
    if (pending > 0) parts.push(`${pending} טרם נבחר מידה/סקיצה`);
    return parts.join(' · ');
}

function cupsText(g) {
    return (g.cups || []).map(c => `${esc(c.label || 'כוס')} × ${c.quantity || 1}`).join(' · ');
}

function groupDetails(cal, g) {
    const line = (k, v) => (v ? `<div class="sc-gd-line"><span class="k">${k}</span><span class="v">${v}</span></div>` : '');
    const isCandles = g.workshopType === 'candles';
    const isCeramics = g.workshopType === 'ceramics';
    const units = g.rugCount
        ? (isCandles
            ? `<b>${g.rugCount}</b> נרות${g.extraCandleCount ? ` (מתוכם ${g.extraCandleCount} נוספים)` : ''}`
            : (isCeramics ? `<b>${g.rugCount}</b> כלים` : ''))
        : '';
    const rugs = !isCandles && !isCeramics ? rugSizesText(g) : '';
    const phone = g.organizerPhone ? `<a dir="ltr" href="tel:${esc(g.organizerPhone)}">${esc(g.organizerPhone)}</a>` : '';
    const email = g.organizerEmail ? `<a dir="ltr" href="mailto:${esc(g.organizerEmail)}">${esc(g.organizerEmail)}</a>` : '';
    const promo = g.promoCoupon?.code ? `קופון מתנה ${esc(g.promoCoupon.code)} (${g.promoCoupon.status === 'redeemed' || g.promoCoupon.redeemedAt ? 'מומש' : esc(g.promoCoupon.status || 'הונפק')})` : '';
    const coupon = g.couponCode || g.couponName
        ? `✓ נוצל: ${esc(g.couponCode || g.couponName)}${g.paidDiscount ? ` (−${shekel(g.paidDiscount)})` : ''}`
        : (g.paidDiscount ? `הנחה ${shekel(g.paidDiscount)}` : 'לא נוצל קוד קופון');
    const sketches = (g.sketches || []).map((s, i) => ({ img: s.img, caption: `${s.participantName || `שטיח ${i + 1}`} · ${fmtSize(s.size)}`, badge: fmtSize(s.size) }));
    const cups = (g.cups || []).map(c => ({ img: c.image, caption: `${c.label || 'כוס'} × ${c.quantity}`, badge: c.label || (c.quantity > 1 ? `×${c.quantity}` : '') }));
    const people = (g.participants || []).map(p => `${esc(p.name)}${p.phone ? ` (<span dir="ltr">${esc(p.phone)}</span>)` : ''}${p.childrenCount ? ` +${p.childrenCount} ילדים` : ''}`).join('<br>');
    const payLinkRow = g.paymentLinkUrl ? `<div class="sc-gd-line"><span class="k">קישור תשלום</span><span class="v" style="display:flex;gap:6px;flex-wrap:wrap;align-items:center">
        <a href="${esc(g.paymentLinkUrl)}" target="_blank" rel="noopener">פתיחת קישור</a>
        <button type="button" class="sc-btn sm" data-action="cal-copy-paylink" data-url="${esc(g.paymentLinkUrl)}">העתקת קישור</button>
    </span></div>` : '';
    const canMarkPaid = !!(g.unpaid && g.manualOrder && g.paymentLinkId);
    const confirmingPaid = cal.markPaidConfirm === g.id;
    const markPaidBlock = canMarkPaid ? (confirmingPaid ? `<div class="sc-inline" style="margin-top:6px">
        <span style="font-size:12px">לסמן כשולמה? קישור התשלום יבוטל וההזמנה תופעל.</span>
        <button type="button" class="sc-btn primary sm" data-action="cal-markpaid-confirm" data-id="${esc(g.orderId || g.id)}">אישור תשלום</button>
        <button type="button" class="sc-btn sm" data-action="cal-markpaid-cancel">חזרה</button>
    </div>` : `<div style="margin-top:6px;display:flex;justify-content:flex-end">
        <button type="button" class="sc-btn primary sm" data-action="cal-markpaid-ask" data-id="${esc(g.id)}">✓ סימון כשולמה</button>
    </div>`) : '';
    const canCancel = !!(g.manualOrder || g.paymentLinkId);
    const confirmingCancel = cal.cancelOrderConfirm === g.id;
    const cancelBlock = canCancel ? (confirmingCancel ? `<div class="sc-inline" style="margin-top:6px">
        <span style="font-size:12px">לבטל את ההזמנה?${g.paymentLinkId ? ' קישור התשלום יבוטל מיד.' : ''}</span>
        <button type="button" class="sc-btn danger sm" data-action="cal-cancel-order-confirm" data-id="${esc(g.orderId || g.id)}">אישור ביטול</button>
        <button type="button" class="sc-btn sm" data-action="cal-cancel-order-cancel">חזרה</button>
    </div>` : `<div style="margin-top:6px;display:flex;justify-content:flex-end">
        <button type="button" class="sc-btn danger sm" data-action="cal-cancel-order-ask" data-id="${esc(g.id)}">ביטול הזמנה${g.paymentLinkId ? ' וקישור' : ''}</button>
    </div>`) : '';
    return `<div class="sc-gd">
        ${g.unpaid ? `<div class="sc-banner hol">⚠ ${esc(g.statusLabel || 'לא פעילה · טרם שולם')}</div>` : ''}
        ${line('טלפון', phone)}${line('מייל', email)}
        ${line('כמות', units)}${line('מידת שטיחים', rugs)}${line('כוסות', isCandles || isCeramics ? cupsText(g) : '')}
        ${g.unpaid ? line('לתשלום', `<b>${shekel(g.paidTotal)}</b>`) : line('שולם', `<b>${shekel(g.paidTotal)}</b>`)}
        ${payLinkRow}
        ${g.unpaid ? '' : line('קופון', coupon)}${line('קופון מתנה', promo)}
        ${line('הזמנה', g.orderNumber ? `#${esc(g.orderNumber)}` : '')}
        ${line('צ׳ק-אין', g.checkedInAt ? '✓ הגיעו' : '')}
        ${line('משתתפים', people)}
        ${thumbs(sketches, `שטיחים (${sketches.length}${g.rugCount > sketches.length ? `/${g.rugCount}` : ''})`)}
        ${thumbs(cups, 'כוסות')}
        ${g.customerNotes ? `<div class="sc-gd-note"><b>הערת לקוח</b>${esc(g.customerNotes)}</div>` : ''}
        ${g.internalNotes ? `<div class="sc-gd-note int"><b>הערה פנימית</b>${esc(g.internalNotes)}</div>` : ''}
        ${markPaidBlock}${cancelBlock}
    </div>`;
}

function noteEditor(g) {
    return `<div class="sc-inline" style="flex-direction:column;align-items:stretch;margin:2px 6px 8px">
        ${g.customerNotes ? `<div class="sc-gd-note"><b>הערת לקוח</b>${esc(g.customerNotes)}</div>` : ''}
        <label style="font-size:12px">הערה פנימית להזמנה</label>
        <textarea id="scOrderNote" rows="3" maxlength="2000" placeholder="כתבו הערה להזמנה…" style="width:100%;border:1px solid #c9d1da;border-radius:6px;padding:6px 8px;font-family:inherit;font-size:13px;resize:vertical">${esc(g.internalNotes || '')}</textarea>
        <div style="display:flex;gap:6px">
            <button type="button" class="sc-btn primary sm" data-action="cal-note-save" data-id="${esc(g.id)}">שמירה</button>
            <button type="button" class="sc-btn sm" data-action="cal-note-cancel">ביטול</button>
        </div>
    </div>`;
}

function renderParticipants(ce, ev) {
    const cal = calState(ce);
    const addOpen = cal.addCustomer
        && cal.addCustomer.dateKey === ev.dateKey
        && cal.addCustomer.typeId === ev.typeId
        && (cal.addCustomer.start || '') === (ev.start || '');
    const addBar = addOpen
        ? renderAddCustomerPanel(cal)
        : `<div style="display:flex;justify-content:flex-end"><button type="button" class="sc-btn primary sm" data-action="cal-ac-open">+ הוספת לקוח</button></div>`;

    const groups = ce._workshopOrderGroups?.[groupsKey(ev.dateKey, ev.typeId, ev.start)];
    if (!Array.isArray(groups)) {
        return `${addBar}<div class="sc-empty"><span class="sc-mini-spin" style="display:inline-block;vertical-align:middle"></span> טוען משתתפים…</div>`;
    }
    if (!groups.length) {
        return `${addBar}<div class="sc-empty">לא נמצאו הזמנות למפגש זה${ev.people ? ` (${ev.people} משתתפים רשומים ב-Wix Bookings)` : ''}</div>`;
    }
    const activeGroups = groups.filter(g => !g.unpaid);
    const pendingGroups = groups.filter(g => g.unpaid);
    const adults = activeGroups.reduce((s, g) => s + (g.adults || 0), 0);
    const children = activeGroups.reduce((s, g) => s + (g.children || 0), 0);
    const pendingPeople = pendingGroups.reduce((s, g) => s + (g.adults || 0) + (g.children || 0), 0);
    const rows = groups.map(g => {
        const total = (g.adults || 0) + (g.children || 0);
        const parts = [g.adults ? `${g.adults} מבוגרים` : '', g.children ? `${g.children} ילדים` : ''].filter(Boolean).join(' + ');
        const open = !!cal.openGroups[g.id];
        const noteText = [g.customerNotes ? `הערת לקוח: ${g.customerNotes}` : '', g.internalNotes ? `הערה פנימית: ${g.internalNotes}` : ''].filter(Boolean).join('\n') || g.notes || '';
        return `<div class="sc-grp ${open ? 'open' : ''} ${g.unpaid ? 'unpaid' : ''}">
            <div class="sc-row sc-grp-head" data-action="cal-toggle-group" data-id="${esc(g.id)}" role="button" tabindex="0">
                <span class="sc-av" style="background:${g.unpaid ? '#d97706' : '#8b9bb0'}">${esc(initials(g.organizerName))}</span>
                <div class="sc-row-main"><b>${esc(g.organizerName)}</b>
                    <div class="sc-row-sub">${esc(parts || '—')}${g.organizerPhone ? ` · <span dir="ltr">${esc(g.organizerPhone)}</span>` : ''}</div>
                    ${g.unpaid ? `<span class="sc-warn-note">⚠ ${esc(g.statusLabel || 'לא פעילה · טרם שולם')}</span>` : ''}
                </div>
                ${g.orderId ? `<button type="button" class="sc-note-btn ${g.internalNotes ? 'has' : ''}" data-action="cal-note-edit" data-id="${esc(g.id)}" data-tip="${esc(noteText ? `${noteText}\n\n(לחיצה לעריכת הערה)` : 'הוספת הערה להזמנה')}" aria-label="הערות להזמנה">📝</button>`
                    : (noteText ? `<span class="sc-tip sc-note-ico" data-tip="${esc(noteText)}">📝</span>` : '')}
                <span class="sc-badge ${g.unpaid ? 'warn' : ''}">👥 ${total}</span>
                <span class="sc-chev">${open ? '▴' : '▾'}</span>
            </div>
            ${cal.noteEdit === g.id ? noteEditor(g) : ''}
            ${open ? groupDetails(cal, g) : ''}
        </div>`;
    }).join('');
    return `${addBar}${rows}
        <div class="sc-note"><b>סה״כ ${adults + children} משתתפים פעילים</b> ב-${activeGroups.length} קבוצות · ${adults} מבוגרים · ${children} ילדים${pendingGroups.length ? `<br><span style="color:#9a5b00">+ ${pendingPeople} ממתינים לתשלום (${pendingGroups.length} הזמנות לא פעילות)</span>` : ''}</div>`;
}

/** "הכל / הגישו / לא הגישו" segmented filter. */
function submittedSeg(action, value, counts, allLabel = 'הכל') {
    const opts = [['', `${allLabel} (${counts.all})`], ['submitted', `🙋 הגישו (${counts.submitted})`], ['notSubmitted', `✗ לא הגישו (${counts.notSubmitted})`]];
    return `<div class="sc-seg sc-seg-sm" role="tablist">${opts.map(([v, l]) =>
        `<button type="button" class="${value === v ? 'active' : ''}" data-action="${action}" data-val="${v}">${l}</button>`).join('')}</div>`;
}

const PICK_GROUPS = [
    ['covers', '✅ הגישו זמינות לשעות המפגש'],
    ['partial', '◐ הגישו לשעות אחרות ביום זה'],
    ['scheduled', '📌 כבר משובצים ביום זה'],
    ['none', '✗ לא הגישו זמינות ליום זה'],
    ['vacation', '🌴 בחופשה'],
];

function candidateInfo(cal, ev, emp) {
    const rows = dayRows(cal, ev.dateKey, emp.id);
    const own = submittedRows(cal, ev.dateKey, emp.id);
    const skilled = (emp.skillIds || []).includes(ev.typeId);
    const vacation = onVacation(cal, emp.id, ev.dateKey);
    const m = sessionMatch(own, ev);
    const open = isOpenSub(m.sub);
    let group = 'none';
    if (vacation) group = 'vacation';
    else if (open && m.level === 'covers') group = 'covers';
    else if (open) group = 'partial';
    else if (rows.length) group = 'scheduled';
    const scheduledNames = rows.filter(s => s.status === 'SCHEDULED')
        .flatMap(s => s.assignedTypeIds || [])
        .map(id => cal.cache.days[ev.dateKey]?.types?.find(t => t.typeId === id)?.name)
        .filter(Boolean);
    return {
        rows, skilled, vacation, group,
        submitted: own.length > 0,
        matchSub: open && (m.level === 'covers' || m.level === 'partial') ? m.sub : null,
        matchLevel: m.level,
        scheduledNames: [...new Set(scheduledNames)],
    };
}

function renderPickRow(cal, e, info) {
    const p = cal.picker;
    const chips = info.rows.map(s => slotChipHtml(s, { match: info.matchSub?.id === s.id ? info.matchLevel : '' })).join('');
    const primary = info.group === 'covers';
    return `<div class="sc-row ${info.vacation ? 'disabled' : ''}">
        ${avatar(e)}
        <div class="sc-row-main"><b>${esc(e.displayName)}</b>${info.skilled ? '' : ' <span class="sc-badge mute">ללא הכשרה לסדנה</span>'}
            <div class="sc-slots">${chips || '<span class="sc-badge mute">לא הגיש/ה זמינות</span>'}</div>
            ${info.scheduledNames.length ? `<div class="sc-row-sub">📌 משובץ/ת ל${esc(info.scheduledNames.join(', '))}</div>` : ''}
        </div>
        <button type="button" class="sc-btn ${primary ? 'primary' : ''} sm" data-action="cal-pick" data-emp="${esc(e.id)}" data-sub="${esc(info.matchSub?.id || '')}" ${info.vacation ? 'disabled' : ''}>${p.mode === 'swap' ? 'החלפה' : 'הוספה'}</button>
    </div>`;
}

function renderPicker(cal, ev) {
    const p = cal.picker;
    const byId = empById(cal);
    const all = cal.cache.employees
        .filter(e => e.active && !ev.assignedIds.includes(e.id))
        .map(e => ({ e, info: candidateInfo(cal, ev, e) }));
    const counts = { all: all.length, submitted: all.filter(x => x.info.submitted).length, notSubmitted: all.filter(x => !x.info.submitted).length };
    const mode = cal.pickerFilter || '';
    const list = all.filter(x => !mode || (mode === 'submitted' ? x.info.submitted : !x.info.submitted));
    const sortIn = (a, b) => (b.info.skilled - a.info.skilled) || a.e.displayName.localeCompare(b.e.displayName, 'he');
    const sections = PICK_GROUPS.map(([key, label]) => {
        const items = list.filter(x => x.info.group === key).sort(sortIn);
        if (!items.length) return '';
        return `<div class="sc-pick-group">${label} (${items.length})</div>${items.map(({ e, info }) => renderPickRow(cal, e, info)).join('')}`;
    }).join('');
    const title = p.mode === 'swap' ? `החלפת ${esc(byId[p.fromId]?.displayName || '')} ב…` : 'הוספת עובד/ת למפגש';
    return `<div class="sc-picker">
        <div class="sc-picker-head"><span>${title}</span><button type="button" class="sc-icon-btn" style="width:24px;height:24px;font-size:14px" data-action="cal-picker-close" aria-label="סגירה">✕</button></div>
        <div class="sc-picker-filter">${submittedSeg('cal-picker-filter', mode, counts)}</div>
        <div class="sc-picker-list">${sections || '<div class="sc-empty">אין עובדים התואמים לסינון</div>'}</div>
    </div>`;
}

function renderStaff(cal, ev) {
    const byId = empById(cal);
    const rows = ev.assignedIds.map(id => {
        const emp = byId[id] || { id, displayName: 'עובד/ת' };
        const sub = subFor(cal, ev.dateKey, id);
        const editing = cal.editHours === id && sub;
        const confirming = cal.removeConfirm === id;
        const tmp = !sub || String(sub.id).startsWith('tmp-');
        return `<div class="sc-row" style="flex-wrap:wrap">
            ${avatar(emp)}
            <div class="sc-row-main"><b>${esc(emp.displayName)}</b>${hoursLine(cal, ev.dateKey, emp, sub)}</div>
            <div class="sc-row-actions">
                <button type="button" class="sc-btn sm" data-action="cal-edit-hours" data-emp="${esc(id)}" ${tmp ? 'disabled title="ממתין לשמירה"' : ''}>שעות</button>
                <button type="button" class="sc-btn sm" data-action="cal-swap-open" data-emp="${esc(id)}">החלפה</button>
                <button type="button" class="sc-btn danger sm" data-action="cal-remove-ask" data-emp="${esc(id)}">הסרה</button>
            </div>
            ${editing ? `<div style="width:100%">${hoursEditor(sub)}</div>` : ''}
            ${confirming ? `<div class="sc-inline" style="width:100%">
                <span style="font-size:12px">להסיר את ${esc(emp.displayName)} מהסדנה?</span>
                <button type="button" class="sc-btn primary sm" data-action="cal-remove" data-emp="${esc(id)}" data-disposition="restore">הסרה (החזרה להגשות)</button>
                <button type="button" class="sc-btn danger sm" data-action="cal-remove" data-emp="${esc(id)}" data-disposition="delete">מחיקת המשמרת</button>
                <button type="button" class="sc-btn sm" data-action="cal-remove-cancel">ביטול</button>
            </div>` : ''}
        </div>`;
    }).join('');
    const multiSession = (ev.type?.slots || []).length > 1;
    const av = sessionAvailability(cal, ev);
    const avNote = av.covers
        ? `<span class="sc-badge ok">🙋 ${av.covers} הגישו זמינות לשעות המפגש${av.skilled !== av.covers ? ` · ${av.skilled} מוכשרים` : ''}</span>`
        : `<span class="sc-badge mute">אף עובד/ת לא הגיש/ה זמינות לשעות המפגש${av.partial ? ` · ${av.partial} הגישו חלקית` : ''}</span>`;
    return `${multiSession ? '<div class="sc-note">השיבוץ חל על מפגש זה בלבד — שאר המפגשים באותו יום לא מושפעים.</div>' : ''}
        ${rows || '<div class="sc-empty">אין עובדים משובצים</div>'}
        ${cal.picker ? renderPicker(cal, ev) : `<div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><button type="button" class="sc-btn primary" data-action="cal-picker-open">+ הוספת עובד/ת</button>${avNote}</div>`}`;
}

function renderSessionDrawer(ce, cal) {
    const d = cal.drawer;
    const ev = findEvent(cal, d.dateKey, d.typeId, d.start);
    if (!ev) {
        return `${drawerOpen(cal, 'המפגש לא נמצא')}<div class="sc-dr-head">${backBtn(cal)}<h3>המפגש לא נמצא</h3><button type="button" class="sc-icon-btn" data-action="cal-close-drawer" aria-label="סגירה">✕</button></div>
            <div class="sc-dr-body"><div class="sc-empty">ייתכן שהמפגש בוטל או הוסר.</div></div></aside>`;
    }
    const col = colorForType(ev.typeId, cal.cache.workshopTypes);
    const cap = eventCapacity(ev);
    const st = eventStaffState(cal, ev);
    const tab = cal.drawerTab === 'staff' ? 'staff' : 'participants';
    const groups = ce._workshopOrderGroups?.[groupsKey(ev.dateKey, ev.typeId, ev.start)];
    return `${drawerOpen(cal, ev.name)}
        <div class="sc-dr-head">
            ${backBtn(cal)}
            <span class="sc-dr-color" style="background:${col.border}"></span>
            <h3>${esc(ev.name)}</h3>
            <button type="button" class="sc-icon-btn" data-action="cal-close-drawer" aria-label="סגירה">✕</button>
        </div>
        <div class="sc-dr-when">${esc(fmtDayLong(ev.dateKey))} · <span dir="ltr">${esc(timeText(ev))}</span></div>
        <div class="sc-dr-stats">
            <div class="sc-stat"><span>משתתפים</span><b>${cap.total != null ? `${cap.booked}/${cap.total}` : cap.booked}</b></div>
            <div class="sc-stat"><span>מקומות פנויים</span><b>${cap.open != null ? cap.open : '—'}</b></div>
            <div class="sc-stat ${st.missing ? 'warn' : (ev.required ? 'ok' : '')}"><span>צוות</span><b>${st.assigned}${ev.required ? `/${ev.required}` : ''}</b></div>
        </div>
        <div class="sc-tabs" role="tablist">
            <button type="button" class="sc-tab ${tab === 'participants' ? 'active' : ''}" data-action="cal-tab" data-tab="participants">משתתפים${Array.isArray(groups) ? ` (${groups.length} קבוצות)` : ''}</button>
            <button type="button" class="sc-tab ${tab === 'staff' ? 'active' : ''}" data-action="cal-tab" data-tab="staff">צוות (${st.assigned})</button>
        </div>
        <div class="sc-dr-body">${tab === 'staff' ? renderStaff(cal, ev) : renderParticipants(ce, ev)}</div>
        ${tab === 'staff' ? `<div class="sc-dr-foot">
            <label class="sc-check"><input type="checkbox" data-action="cal-notify" ${cal.notify ? 'checked' : ''}> שליחת עדכון וואטסאפ לעובדים</label>
            <button type="button" class="sc-btn ghost sm" data-action="cal-open-day" data-date="${ev.dateKey}">פרטי היום ›</button>
        </div>` : ''}
    </aside>`;
}

// ---------------------------------------------------------------------------
// Day drawer
// ---------------------------------------------------------------------------

function renderDaySettings(cal, dateKey) {
    const f = dayFlags(cal, dateKey);
    const canRules = !!cal.cache.permissions.manageRules;
    const mode = f.holiday?.mode || '';
    const sk = cal.sketchConfirm?.dateKey === dateKey ? cal.sketchConfirm : null;
    const rulesBlock = canRules ? `
        <div class="sc-field"><label>הגשות ליום זה</label>
            <div style="display:flex;gap:6px;flex-wrap:wrap">
                <button type="button" class="sc-btn sm ${f.blocked ? 'danger' : ''}" data-action="cal-day-flag" data-flag="blocked" data-on="${f.blocked ? '0' : '1'}" data-date="${dateKey}">${f.blocked ? 'ביטול חסימת היום' : 'חסימת היום להגשות'}</button>
                <button type="button" class="sc-btn sm" data-action="cal-day-flag" data-flag="promoted" data-on="${f.promoted ? '0' : '1'}" data-date="${dateKey}">${f.promoted ? 'ביטול קידום היום' : 'קידום היום (דרושים ⭐)'}</button>
            </div>
        </div>
        <div class="sc-field"><label>מועד / חג${f.holiday?.name ? ` — ${esc(f.holiday.name)}` : ''}</label>
            <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center">
                <select id="scHolMode" data-action="cal-hol-mode">
                    <option value="" ${mode === '' ? 'selected' : ''}>יום רגיל</option>
                    <option value="CLOSED" ${mode === 'CLOSED' ? 'selected' : ''}>עסק סגור</option>
                    <option value="SHORT" ${mode === 'SHORT' ? 'selected' : ''}>יום מקוצר</option>
                </select>
                <input type="text" inputmode="numeric" maxlength="5" class="epa-time-input" id="scHolStart" value="${esc(f.holiday?.shortStart || '')}" placeholder="פתיחה" ${mode === 'SHORT' ? '' : 'disabled'}>
                <input type="text" inputmode="numeric" maxlength="5" class="epa-time-input" id="scHolEnd" value="${esc(f.holiday?.shortEnd || '')}" placeholder="סגירה" ${mode === 'SHORT' ? '' : 'disabled'}>
                <button type="button" class="sc-btn primary sm" data-action="cal-save-holiday" data-date="${dateKey}">שמירה</button>
            </div>
        </div>
        <div class="sc-field"><label>🧵 תפירת סקיצות (מוצג רק לעובדים עם ההרשאה)</label>
            ${cal.cache.days[dateKey]?.hasTufting ? '<span class="sc-warn-note">⚠ קיימת סדנת טאפטינג ביום זה — ודאו שאין התנגשות</span>' : ''}
            <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin-top:4px">
                <input type="text" inputmode="numeric" maxlength="5" class="epa-time-input" id="scSketchStart" value="${esc(sk?.startTime || f.sketch?.startTime || '')}" placeholder="התחלה">
                <input type="text" inputmode="numeric" maxlength="5" class="epa-time-input" id="scSketchEnd" value="${esc(sk?.endTime || f.sketch?.endTime || '')}" placeholder="סיום">
                <button type="button" class="sc-btn primary sm" data-action="cal-save-sketch" data-date="${dateKey}">שמירה</button>
                ${f.sketch ? `<button type="button" class="sc-btn danger sm" data-action="cal-delete-sketch" data-date="${dateKey}">מחיקה</button>` : ''}
                ${sk ? `<button type="button" class="sc-btn danger sm" data-action="cal-confirm-sketch" data-date="${dateKey}">אישור למרות ההתנגשות</button>` : ''}
            </div>
        </div>` : '';
    return `<div class="sc-section"><h4>⚙️ הגדרות יום</h4>
        <div class="sc-field"><label>הודעה לעובדים ליום זה (מוצגת בלוח שלהם)</label>
            <textarea id="scDayNote" rows="2" placeholder="כתבו הודעה לצוות…">${esc(f.note?.message || '')}</textarea>
            <div style="display:flex;gap:6px;margin-top:4px">
                <button type="button" class="sc-btn primary sm" data-action="cal-save-note" data-date="${dateKey}">שמירת הודעה</button>
                ${f.note ? `<button type="button" class="sc-btn danger sm" data-action="cal-clear-note" data-date="${dateKey}">מחיקה</button>` : ''}
            </div>
        </div>
        ${rulesBlock}
    </div>`;
}

/** Where one submitted slot can be scheduled: overlapping sessions, opening/closing, or the shift itself. */
function renderSlotMenu(cal, dateKey, sub, events) {
    const attrs = `data-action="cal-slot-assign" data-sub="${esc(sub.id)}" data-emp="${esc(sub.employeeId)}" data-date="${esc(dateKey)}"`;
    const fits = events
        .filter(ev => !ev.assignedIds.includes(sub.employeeId))
        .map(ev => ({ ev, level: sessionMatch([sub], ev).level }))
        .filter(x => x.level === 'covers' || x.level === 'partial');
    const evBtns = fits.map(({ ev, level }) => {
        const st = eventStaffState(cal, ev);
        return `<button type="button" class="sc-btn sm ${level === 'covers' && st.missing ? 'primary' : ''}" ${attrs} data-type="${esc(ev.typeId)}" data-start="${esc(ev.start || '')}">
            ${esc(ev.name)} <span dir="ltr">${esc(timeText(ev))}</span> · צוות ${st.assigned}${ev.required ? `/${ev.required}` : ''}${level === 'partial' ? ' · חלקי' : ''}</button>`;
    }).join('');
    return `<div class="sc-inline sc-slot-menu" style="width:100%">
        <span style="font-size:12px;width:100%">שיבוץ משמרת ${esc(slotLabel(sub))} <span dir="ltr">${esc(sub.startTime)}–${esc(sub.endTime)}</span> ל:</span>
        ${evBtns || '<span class="sc-badge mute">אין סדנה פנויה בשעות האלה</span>'}
        <button type="button" class="sc-btn sm" ${attrs} data-wt="OPENING">${WORK_TYPE_LABELS.OPENING}</button>
        <button type="button" class="sc-btn sm" ${attrs} data-wt="CLOSING">${WORK_TYPE_LABELS.CLOSING}</button>
        <button type="button" class="sc-btn sm" ${attrs} data-wt="WORKSHOP">✓ אישור המשמרת (ללא סדנה)</button>
        <button type="button" class="sc-btn ghost sm" data-action="cal-slot-menu-close">סגירה</button>
    </div>`;
}

function renderRosterRow(cal, dateKey, entry, events) {
    const { emp, rows, own, vacation } = entry;
    const sub = subFor(cal, dateKey, emp.id);
    const tmp = !sub || String(sub.id).startsWith('tmp-');
    const issue = sub ? coverageIssue(cal, dateKey, emp.id) : null;
    const ws = [...new Set(rows.filter(s => s.status === 'SCHEDULED').flatMap(s => s.assignedTypeIds || []))]
        .map(id => cal.cache.days[dateKey]?.types?.find(t => t.typeId === id)?.name).filter(Boolean);
    const wt = sub?.status === 'SCHEDULED' && sub.workType && sub.workType !== 'WORKSHOP' ? WORK_TYPE_LABELS[sub.workType] : '';
    let badge = '';
    if (vacation) badge = '<span class="sc-badge warn">🌴 בחופשה</span>';
    else if (!own.length) badge = rows.length ? '<span class="sc-badge warn">שובץ/ה ע״י מנהל/ת · לא הגיש/ה</span>' : '<span class="sc-badge mute">לא הגיש/ה זמינות</span>';
    const chips = rows.map(s => slotChipHtml(s, { action: 'cal-slot-menu', active: cal.slotMenu === s.id })).join('');
    const menuSub = rows.find(s => s.id === cal.slotMenu && isOpenSub(s));
    return `<div class="sc-row" style="flex-wrap:wrap">
        ${avatar(emp)}
        <div class="sc-row-main"><b>${esc(emp.displayName)}</b> ${badge}
            ${chips ? `<div class="sc-slots">${chips}</div>` : ''}
            ${ws.length || wt ? `<div class="sc-row-sub">🎨 ${esc([...ws, wt].filter(Boolean).join(', '))}</div>` : ''}
            ${issue ? `<span class="sc-warn-note">⚠ ${esc(issue)}</span>` : ''}
        </div>
        ${sub ? `<div class="sc-row-actions"><button type="button" class="sc-btn sm" data-action="cal-edit-hours" data-emp="${esc(emp.id)}" ${tmp ? 'disabled' : ''}>שעות</button></div>` : ''}
        ${cal.editHours === emp.id && sub ? `<div style="width:100%">${hoursEditor(sub)}</div>` : ''}
        ${menuSub ? renderSlotMenu(cal, dateKey, menuSub, events) : ''}
    </div>`;
}

function renderDayRoster(cal, dateKey, events) {
    const { submitted, notSubmitted } = dayRoster(cal, dateKey);
    const onDay = [...submitted, ...notSubmitted.filter(x => x.rows.length)];
    const mode = cal.dayFilter || '';
    let list = onDay;
    if (mode === 'submitted') list = submitted;
    else if (mode === 'notSubmitted') list = notSubmitted;
    const counts = { all: onDay.length, submitted: submitted.length, notSubmitted: notSubmitted.length };
    const hasOpen = submitted.some(x => x.own.some(isOpenSub));
    const empty = { submitted: 'אף עובד/ת לא הגיש/ה זמינות ליום זה', notSubmitted: 'כל העובדים הגישו זמינות ליום זה' }[mode] || 'אין הגשות או שיבוצים ליום זה';
    return `<div class="sc-section">
        <h4 class="sc-h4-row"><span>עובדים ביום זה</span>${submittedSeg('cal-day-filter', mode, counts, 'ביום זה')}</h4>
        ${hasOpen && mode !== 'notSubmitted' ? '<div class="sc-side-hint">לחצו על משמרת ירוקה כדי לשבץ אותה לסדנה, לפתיחה או לקיפול.</div>' : ''}
        ${list.map(entry => renderRosterRow(cal, dateKey, entry, events)).join('') || `<div class="sc-empty">${empty}</div>`}
    </div>`;
}

function renderDayDrawer(cal) {
    const dateKey = cal.drawer.dateKey;
    const f = dayFlags(cal, dateKey);
    const byId = empById(cal);
    const events = buildEvents(cal, [dateKey], { applyFilters: false }).sort((a, b) => (a.startMin ?? -1) - (b.startMin ?? -1));
    const banners = [
        f.blocked ? '<div class="sc-banner blk">🚫 היום חסום להגשות</div>' : '',
        f.holiday && (f.holiday.name || f.holiday.mode) ? `<div class="sc-banner hol">🕎 ${esc(f.holiday.name || 'מועד')}${f.closed ? ' · עסק סגור' : ''}${f.holiday.mode === 'SHORT' ? ` · יום מקוצר ${esc(f.holiday.shortStart || '')}–${esc(f.holiday.shortEnd || '')}` : ''}</div>` : '',
        f.note?.message ? `<div class="sc-banner note">✉ ${esc(f.note.message)}</div>` : '',
    ].join('');

    const evRows = events.map(ev => {
        const col = colorForType(ev.typeId, cal.cache.workshopTypes);
        const st = eventStaffState(cal, ev);
        return `<button type="button" class="sc-ev-list-item" data-action="cal-open-event" data-date="${dateKey}" data-type="${esc(ev.typeId)}" data-start="${esc(ev.start || '')}">
            <span class="sc-swatch" style="background:${col.border};width:12px;height:12px"></span>
            <span class="time">${esc(timeText(ev))}</span>
            <span style="flex:1">${esc(ev.name)}</span>
            <span class="sc-badge ${st.missing ? 'warn' : 'ok'}">צוות ${st.assigned}${ev.required ? `/${ev.required}` : ''}</span>
        </button>`;
    }).join('');

    const empOptions = cal.cache.employees.filter(e => e.active && !onVacation(cal, e.id, dateKey))
        .map(e => `<option value="${esc(e.id)}">${esc(e.displayName)}</option>`).join('');

    const dayVacs = vacationsOnDate(cal, dateKey);
    const vacRows = dayVacs.map(v => {
        const emp = byId[v.employeeId] || { id: v.employeeId, displayName: 'עובד/ת' };
        return `<div class="sc-row">
            ${avatar(emp)}
            <div class="sc-row-main"><b>${esc(emp.displayName)}</b>
                <div class="sc-row-sub">🌴 בחופשה (${esc(v.startDate)}${v.endDate && v.endDate !== v.startDate ? ` – ${esc(v.endDate)}` : ''})${v.notes ? ` · ${esc(v.notes)}` : ''}</div>
            </div>
        </div>`;
    }).join('');

    return `${drawerOpen(cal, fmtDayLong(dateKey))}
        <div class="sc-dr-head">
            ${backBtn(cal)}
            <h3>${esc(fmtDayLong(dateKey))}</h3>
            <button type="button" class="sc-icon-btn" data-action="cal-close-drawer" aria-label="סגירה">✕</button>
        </div>
        <div class="sc-dr-body">
            ${banners}
            ${dayVacs.length ? `<div class="sc-section"><h4>🌴 חופשות ביום זה (${dayVacs.length})</h4>${vacRows}</div>` : ''}
            <div class="sc-section"><h4>סדנאות ביום זה (${events.length})</h4>${evRows || '<div class="sc-empty">אין סדנאות ביום זה</div>'}</div>
            ${renderDayRoster(cal, dateKey, events)}
            <div class="sc-section"><h4>שיבוץ ללא סדנה (פתיחה / קיפול)</h4>
                <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center" class="sc-field">
                    <select id="scDayAssignEmp">${empOptions}</select>
                    <select id="scDayAssignWT">${Object.entries(WORK_TYPE_LABELS).map(([v, l]) => `<option value="${v}" ${v === 'OPENING' ? 'selected' : ''}>${l}</option>`).join('')}</select>
                    <button type="button" class="sc-btn primary sm" data-action="cal-day-assign" data-date="${dateKey}">שיבוץ</button>
                </div>
                <label class="sc-check"><input type="checkbox" data-action="cal-notify" ${cal.notify ? 'checked' : ''}> שליחת עדכון וואטסאפ לעובד/ת</label>
            </div>
            ${renderDaySettings(cal, dateKey)}
        </div>
    </aside>`;
}

export function renderDrawer(ce) {
    const cal = calState(ce);
    if (!cal.drawer) return '';
    return cal.drawer.kind === 'day' ? renderDayDrawer(cal) : renderSessionDrawer(ce, cal);
}
