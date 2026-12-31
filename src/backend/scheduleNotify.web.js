/** Sends the queued schedule notifications after a multi-assignment save (one digest per employee). */
import { Permissions, webMethod } from 'wix-web-module';
import { assertEmployeeAccess } from 'backend/staffRoles.js';
import { flushOutbox } from 'backend/notificationOutbox.js';

export const flushScheduleNotifications = webMethod(Permissions.SiteMember, async () => {
    await assertEmployeeAccess('manageScheduling');
    await flushOutbox({ force: true });
    return { ok: true };
});
