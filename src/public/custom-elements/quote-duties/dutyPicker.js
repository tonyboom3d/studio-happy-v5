/** "Who does what" rows for the quotes dashboard staff pane. */
export function renderDutyPicker({ duties, staff, busyStaff, blocked, esc }) {
    if (!duties.length || !staff.length) return '';
    const nameOf = Object.fromEntries(staff.map((a) => [a.id, a.name]));
    const rows = duties.map((d) => {
        const addon = `data-addon="${esc(d.id)}"`;
        const chips = d.staffIds.map((id) => `<span class="tag">${esc(nameOf[id] || 'עובד/ת')}${blocked ? '' : `<button type="button" data-act="delDuty" ${addon} data-id="${esc(id)}" aria-label="הסר">✕</button>`}</span>`).join('');
        const trained = (a) => d.trainedIds.includes(a.id);
        const options = staff.filter((a) => !d.staffIds.includes(a.id))
            .sort((a, b) => trained(b) - trained(a) || a.name.localeCompare(b.name, 'he'))
            .map((a) => {
                const notes = [trained(a) ? '' : 'ללא הכשרה', busyStaff[a.id]?.length ? 'תפוס/ה באותו יום' : ''].filter(Boolean).join(', ');
                return `<option value="${esc(a.id)}">${esc(a.name)}${notes ? ` (${notes})` : ''}</option>`;
            }).join('');
        return `<div class="staffRow"><b>${esc(d.emoji)} ${esc(d.title)}</b>
            <div class="tags">${chips || '<span class="badge amber">לא שובץ</span>'}</div>
            ${blocked ? '' : `<select data-duty="${esc(d.id)}" style="width:100%" aria-label="שיבוץ ל${esc(d.title)}"><option value="">+ שיבוץ</option>${options}</select>`}</div>`;
    }).join('');
    return `<div style="margin-top:12px"><b>מי עושה מה</b>${rows}</div>`;
}
