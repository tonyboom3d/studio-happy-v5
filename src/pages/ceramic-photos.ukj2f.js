/**
 * Ceramic photos page (/ceramic-photos).
 * Custom element `#ceramicPhotos1` (tag ceramic-photos).
 * ?token= selects the workshop. The visitor must be a Dashboard_Roles member.
 */
import wixLocation from 'wix-location';
import { authentication } from 'wix-members-frontend';
import {
    getCeramicPhotoSession,
    uploadCeramicPhoto,
    addCeramicItem,
    removeCeramicItemPhoto,
} from 'backend/ceramicPhotoService.web.js';

const ELEMENT_ID = '#ceramicPhotos1';

function parseError(err) {
    const raw = err?.message || String(err);
    const sep = raw.indexOf(':');
    const code = sep === -1 ? 'ERROR' : raw.slice(0, sep);
    const rest = sep === -1 ? raw : raw.slice(sep + 1).trim();
    const message = /[\u0590-\u05FF]/.test(rest) ? rest : 'אירעה שגיאה. נסו שוב.';
    return { code, message };
}

$w.onReady(async function () {
    const el = $w(ELEMENT_ID);
    if (!el) {
        console.error(`[ceramic-photos] ELEMENT NOT FOUND: ${ELEMENT_ID}`);
        return;
    }

    const token = wixLocation.query?.token || null;
    const setSession = (payload) => el.setAttribute('session-data', JSON.stringify({ ...payload, __ts: Date.now() }));

    if (!token) {
        setSession({ error: true, code: 'NOT_FOUND', message: 'חסר קישור תקין.' });
        return;
    }

    const respond = async (requestId, orderId, call) => {
        try {
            const result = await call();
            el.setAttribute('action-result', JSON.stringify({ requestId, orderId, pieces: result.pieces, __ts: Date.now() }));
        } catch (err) {
            console.error('[ceramic-photos] action failed:', err?.message || err);
            const parsed = parseError(err);
            el.setAttribute('action-result', JSON.stringify({ requestId, error: true, code: parsed.code, message: parsed.message, __ts: Date.now() }));
        }
    };

    el.on('upload-photo', (event) => {
        const { requestId, orderId, itemKey, imageBase64 } = event.detail || {};
        respond(requestId, orderId, () => uploadCeramicPhoto(token, orderId, itemKey, imageBase64));
    });

    el.on('add-item', (event) => {
        const { requestId, orderId } = event.detail || {};
        respond(requestId, orderId, () => addCeramicItem(token, orderId));
    });

    el.on('remove-photo', (event) => {
        const { requestId, orderId, itemKey } = event.detail || {};
        respond(requestId, orderId, () => removeCeramicItemPhoto(token, orderId, itemKey));
    });

    async function loadSession() {
        try {
            setSession(await getCeramicPhotoSession(token));
        } catch (err) {
            console.error('[ceramic-photos] getCeramicPhotoSession failed:', err?.message || err);
            setSession({ error: true, ...parseError(err) });
        }
    }

    el.on('login-request', async () => {
        try {
            await authentication.promptLogin({ mode: 'login', modal: true });
            if (authentication.loggedIn()) await loadSession();
        } catch (err) {
            console.warn('[ceramic-photos] promptLogin cancelled/failed:', err?.message || err);
        }
    });

    if (!authentication.loggedIn()) {
        setSession({ error: true, code: 'NOT_LOGGED_IN', message: 'נדרשת התחברות של עובד כדי לצלם את הכלים.' });
        return;
    }

    await loadSession();
});
