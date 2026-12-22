// Employee add-on trainings: Dashboard_Roles.connectedTrainings -> addons_events.
import wixData from 'wix-data';
import { loadAddonsCatalog } from 'backend/quoteCore.js';

/** null on failure, so the UI hides the checkboxes instead of showing them empty. */
export const loadTrainingCatalog = () => loadAddonsCatalog().catch((err) => {
    console.error('[staffTrainings] catalog load failed:', err?.message || err);
    return null;
});

export const trainingList = (catalog) => (catalog || []).map(({ id, title, emoji }) => ({ id, title, emoji }));

export const withTrainings = (employees, catalog) => (catalog
    ? employees.map((e) => ({ ...e, trainingIds: catalog.filter((a) => a.trainedIds.includes(e.id)).map((a) => a.id) }))
    : employees);

/** Multi-reference: wixData.update ignores it. */
export async function saveTrainings(roleId, trainingIds) {
    const ids = trainingIds.filter((id) => typeof id === 'string' && id);
    await wixData.replaceReferences('Dashboard_Roles', 'connectedTrainings', roleId, ids, { suppressAuth: true });
}
