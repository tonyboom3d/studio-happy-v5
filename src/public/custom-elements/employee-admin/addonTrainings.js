/** Add-on trainings (addons_events) on the employee card. */

/** Empty when the data is not loaded, so a save never wipes existing trainings. */
export function trainingOptions(employee, d, esc) {
    const list = Array.isArray(employee.trainingIds) ? d.addonTrainings || [] : [];
    const has = new Set(employee.trainingIds || []);
    return {
        total: list.length,
        enabled: list.filter((a) => has.has(a.id)).length,
        html: list.map((a) => `<label><input type="checkbox" class="epa-training" value="${esc(a.id)}" ${has.has(a.id) ? 'checked' : ''}> ${esc(`${a.emoji} ${a.title}`.trim())}</label>`).join(''),
    };
}

/** undefined when the checkboxes are not on screen (collapsed accordion). */
export function readTrainingIds(ce) {
    const boxes = [...ce.querySelectorAll('.epa-training')];
    return boxes.length ? boxes.filter((x) => x.checked).map((x) => x.value) : undefined;
}
