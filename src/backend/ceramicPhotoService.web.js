/**
 * Ceramic photo web methods.
 * The photo page: SiteMember + an active Dashboard_Roles row. The ?token=
 * only selects the workshop. The dashboard methods reuse the same store
 * after a viewDashboard check.
 */
import { Permissions, webMethod } from 'wix-web-module';
import { assertPermission, getCurrentStaffName } from 'backend/dashboardService.web.js';
import { assertCeramicPhotoStaff, loadOrdersByToken, buildSessionDto } from 'backend/ceramicPhotos/ceramicPhotoSession.js';
import { saveCeramicPhoto, addExtraCeramicPiece, removeCeramicPhoto } from 'backend/ceramicPhotos/ceramicPhotoStore.js';

const asText = (v) => String(v || '').trim();

export const getCeramicPhotoSession = webMethod(Permissions.SiteMember, async (token) => {
    await assertCeramicPhotoStaff();
    const orders = await loadOrdersByToken(asText(token));
    return buildSessionDto(orders);
});

export const uploadCeramicPhoto = webMethod(Permissions.SiteMember, async (token, orderId, itemKey, imageBase64) => {
    const { name } = await assertCeramicPhotoStaff();
    return saveCeramicPhoto(asText(orderId), asText(itemKey), imageBase64, name, asText(token));
});

export const addCeramicItem = webMethod(Permissions.SiteMember, async (token, orderId) => {
    const { name } = await assertCeramicPhotoStaff();
    return addExtraCeramicPiece(asText(orderId), name, asText(token));
});

export const removeCeramicItemPhoto = webMethod(Permissions.SiteMember, async (token, orderId, itemKey) => {
    const { name } = await assertCeramicPhotoStaff();
    return removeCeramicPhoto(asText(orderId), asText(itemKey), name, asText(token));
});

export const uploadCeramicPhotoFromDashboard = webMethod(Permissions.SiteMember, async (orderId, itemKey, imageBase64) => {
    await assertPermission('viewDashboard');
    const name = await getCurrentStaffName();
    return saveCeramicPhoto(asText(orderId), asText(itemKey), imageBase64, name || 'דשבורד');
});

export const addCeramicPieceFromDashboard = webMethod(Permissions.SiteMember, async (orderId) => {
    await assertPermission('viewDashboard');
    const name = await getCurrentStaffName();
    return addExtraCeramicPiece(asText(orderId), name || 'דשבורד');
});
