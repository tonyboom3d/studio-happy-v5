/** "Who does what" section of a private-event drawer: one row per add-on. */
import { onVacation } from './calendarStore.js';
import { esc } from './calendarViews.js';

export function renderQuoteDuties(cal, ev) {
    if (!ev.duties?.length) return '';
    const nameOf = Object.fromEntries(cal.cache.employees.map((e) => [e.id, e.displayName]));
    const rows = ev.duties.map((d) => {
        const addon = `data-addon="${esc(d.id)}"`;
        const chips = d.staffIds.map((id) => `<span class="sc-badge ok">${esc(nameOf[id] || 'עובד/ת')} <button type="button" data-action="cal-duty-remove" ${addon} data-emp="${esc(id)}" aria-label="הסרה" style="border:0;background:none;cursor:pointer;color:inherit;padding:0 2px">✕</button></span>`).join(' ');
        const trained = (e) => d.trainedIds.includes(e.id);
        const options = cal.cache.employees
            .filter((e) => e.active && !d.staffIds.includes(e.id))
            .sort((a, b) => trained(b) - trained(a) || a.displayName.localeCompare(b.displayName, 'he'))
            .map((e) => {
                const away = onVacation(cal, e.id, ev.dateKey);
                const notes = [trained(e) ? '' : 'ללא הכשרה', away ? 'בחופשה' : ''].filter(Boolean).join(', ');
                return `<option value="${esc(e.id)}" ${away ? 'disabled' : ''}>${esc(e.displayName)}${notes ? ` (${notes})` : ''}</option>`;
            }).join('');
        return `<div class="sc-row" style="flex-wrap:wrap">
            <div class="sc-row-main"><b>${esc(d.emoji)} ${esc(d.title)}</b>
                <div class="sc-row-sub">${chips || '<span class="sc-badge warn">לא שובץ</span>'}</div>
            </div>
            <select class="sc-select" data-action="cal-duty-add" ${addon} aria-label="שיבוץ ל${esc(d.title)}"><option value="">+ שיבוץ</option>${options}</select>
        </div>`;
    }).join('');
    return `<div class="sc-section"><h4>מי עושה מה</h4>${rows}</div>`;
}
