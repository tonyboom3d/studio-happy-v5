/** Who handles which add-on in a private event. Pure helpers, shared by backend and custom elements. */

/**
 * One row per catalog add-on on the event. No manual pick (or all picked staff left the event)
 * → assigned staff trained on it. An empty manual pick means "nobody".
 */
export function effectiveDuties(extras, staffIds, duties, catalog) {
    const byId = new Map((catalog || []).map((a) => [a.id, a]));
    const assigned = staffIds || [];
    const ids = [...new Set((extras || []).map((x) => x.id))].filter((id) => byId.has(id));
    return ids.map((id) => {
        const addon = byId.get(id);
        const manual = duties?.[id];
        const picked = Array.isArray(manual) ? manual.filter((s) => assigned.includes(s)) : [];
        const auto = !Array.isArray(manual) || (manual.length > 0 && !picked.length);
        return { ...addon, auto, staffIds: auto ? assigned.filter((s) => (addon.trainedIds || []).includes(s)) : picked };
    });
}

export const dutiesEmoji = (duties) => (duties || []).map((d) => d.emoji || '').join('');

export const staffDutiesOf = (duties, staffId) => (duties || []).filter((d) => d.staffIds.includes(staffId));

export const staffEmoji = (duties, staffId) => dutiesEmoji(staffDutiesOf(duties, staffId));

/** Display rows: [{ emoji, title, names }]. */
export const namedDuties = (duties, namesById) => (duties || []).map((d) => ({
    emoji: d.emoji || '',
    title: d.title,
    names: d.staffIds.map((id) => namesById[id]).filter(Boolean),
}));
