/**
 * Wix Custom Element: ceramic-photos
 * ----------------------------------
 * דף צילום כלי קרמיקה לעובד — נפתח מקישור WhatsApp עם token (תחילת סדנת קרמיקה).
 *
 * התקנה בוויקס:
 * 1. עמוד חדש (מוסתר מהתפריט) בכתובת /ceramic-photos.
 * 2. Custom Element — Tag Name: ceramic-photos, Source: קובץ זה, ID: #ceramicPhotos1.
 * 3. קוד העמוד: src/pages/ceramic-photos.ukj2f.js.
 *
 * תקשורת:
 * - קלט:  attribute `session-data`  — { workshopName, dateLabel, timeRange, orders: [{ orderId, organizerName,
 *                                        orderNumber, pieces }] } | { error, code: 'NOT_LOGGED_IN'|'ACCESS_DENIED', message }
 * - פלט:  CustomEvent `login-request`
 * - קלט:  attribute `action-result` — { requestId, orderId, pieces } | { requestId, error, message }
 * - פלט:  CustomEvent `upload-photo`  detail = { requestId, orderId, itemKey, imageBase64 }
 * - פלט:  CustomEvent `add-item`      detail = { requestId, orderId }
 * - פלט:  CustomEvent `remove-photo`  detail = { requestId, orderId, itemKey }
 */

const CP_MAX_EDGE = 1600;
const CP_JPEG_QUALITY = 0.82;
const CP_ACTION_TIMEOUT_MS = 60000;

const CP_STYLE = `
ceramic-photos { display: block; direction: rtl; font-family: 'Heebo', 'Segoe UI', Arial, sans-serif; background: #f4f4f6; min-height: 100vh; color: #1f2937; }
ceramic-photos * { box-sizing: border-box; }
.cp-wrap { max-width: 520px; margin: 0 auto; padding: 16px 12px 48px; }
.cp-head { background: #fff; border: 1px solid #e5e7eb; border-radius: 14px; padding: 16px; margin-bottom: 12px; text-align: center; }
.cp-head h1 { margin: 0 0 4px; font-size: 18px; }
.cp-head div { color: #6b7280; font-size: 14px; }
.cp-order { background: #fff; border: 1px solid #e5e7eb; border-radius: 14px; margin-bottom: 10px; overflow: hidden; }
.cp-order-top { width: 100%; display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 14px; background: none; border: none; font-family: inherit; font-size: 15px; font-weight: 700; cursor: pointer; text-align: right; }
.cp-badge { font-size: 12px; font-weight: 700; padding: 3px 9px; border-radius: 999px; background: #fef3c7; color: #92400e; white-space: nowrap; }
.cp-badge.done { background: #d1fae5; color: #065f46; }
.cp-body { padding: 0 14px 14px; border-top: 1px solid #f3f4f6; }
.cp-piece { display: flex; align-items: center; gap: 10px; padding: 10px 0; border-bottom: 1px solid #f3f4f6; }
.cp-piece:last-of-type { border-bottom: none; }
.cp-ref { width: 40px; height: 40px; border-radius: 8px; object-fit: cover; background: #f3f4f6; flex: none; }
.cp-label { flex: 1; font-size: 14px; font-weight: 600; }
.cp-label small { display: block; font-weight: 400; color: #9ca3af; font-size: 11px; }
.cp-photo { width: 64px; height: 64px; border-radius: 10px; object-fit: cover; border: 1px solid #e5e7eb; flex: none; }
.cp-btn { border: 1px solid #d1d5db; background: #fff; border-radius: 10px; padding: 9px 12px; font-size: 13px; font-weight: 700; cursor: pointer; font-family: inherit; color: #374151; }
.cp-btn.primary { background: #7c3aed; border-color: #7c3aed; color: #fff; }
.cp-btn.danger { color: #b91c1c; border-color: #fecaca; padding: 9px 10px; }
.cp-btn:disabled, .cp-btn[aria-disabled="true"] { opacity: .5; pointer-events: none; }
.cp-actions { display: flex; gap: 6px; flex: none; }
.cp-add { width: 100%; margin-top: 10px; border-style: dashed; }
.cp-file { display: none; }
.cp-msg { border-radius: 12px; padding: 16px; font-size: 14.5px; font-weight: 600; text-align: center; }
.cp-msg.bad { background: #fef2f2; border: 1px solid #fecaca; color: #991b1b; }
.cp-toast { position: fixed; bottom: 16px; left: 12px; right: 12px; max-width: 496px; margin: 0 auto; background: #991b1b; color: #fff; border-radius: 12px; padding: 12px 14px; font-size: 14px; font-weight: 600; text-align: center; }
.cp-spinner { width: 34px; height: 34px; border: 3px solid #e5e7eb; border-top-color: #7c3aed; border-radius: 50%; margin: 30px auto; animation: cp-spin .8s linear infinite; }
@keyframes cp-spin { to { transform: rotate(360deg); } }
`;

function cpEsc(str) {
    return String(str ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

/** Downscales to max CP_MAX_EDGE and re-encodes as JPEG data URL (keeps the web-method payload small). */
function cpResizeImage(file) {
    return new Promise((resolve, reject) => {
        const url = URL.createObjectURL(file);
        const img = new Image();
        img.onload = () => {
            const scale = Math.min(1, CP_MAX_EDGE / Math.max(img.width, img.height));
            const canvas = document.createElement('canvas');
            canvas.width = Math.round(img.width * scale);
            canvas.height = Math.round(img.height * scale);
            canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
            URL.revokeObjectURL(url);
            resolve(canvas.toDataURL('image/jpeg', CP_JPEG_QUALITY));
        };
        img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('לא ניתן לקרוא את התמונה.')); };
        img.src = url;
    });
}

class CeramicPhotos extends HTMLElement {
    static get observedAttributes() { return ['session-data', 'action-result']; }

    constructor() {
        super();
        this._session = null;
        this._expanded = new Set();
        this._busy = new Set();
        this._toast = '';
        this._queue = Promise.resolve();
        this._waiters = new Map();
        this._seq = 0;
    }

    connectedCallback() {
        if (!document.getElementById('cp-style')) {
            const style = document.createElement('style');
            style.id = 'cp-style';
            style.textContent = CP_STYLE;
            document.head.appendChild(style);
        }
        this.render();
        this.addEventListener('click', (e) => this.onClick(e));
        this.addEventListener('change', (e) => this.onFileChange(e));
    }

    attributeChangedCallback(name, _old, newVal) {
        if (!newVal) return;
        let parsed;
        try { parsed = JSON.parse(newVal); } catch (err) { console.error('[ceramic-photos] bad JSON attribute:', err); return; }

        if (name === 'session-data') {
            this._session = parsed;
            if (!parsed.error && this._expanded.size === 0 && parsed.orders?.length === 1) this._expanded.add(parsed.orders[0].orderId);
            this.render();
        } else if (name === 'action-result') {
            const waiter = this._waiters.get(parsed.requestId);
            if (waiter) { this._waiters.delete(parsed.requestId); waiter(parsed); }
        }
    }

    onClick(e) {
        if (e.target.closest('[data-login]')) {
            this.dispatchEvent(new CustomEvent('login-request', { bubbles: true }));
            return;
        }
        const toggle = e.target.closest('[data-toggle]');
        if (toggle) {
            const id = toggle.dataset.toggle;
            if (this._expanded.has(id)) this._expanded.delete(id); else this._expanded.add(id);
            return this.render();
        }
        const add = e.target.closest('[data-add]');
        if (add) return this.runAction('add-item', { orderId: add.dataset.add }, `add:${add.dataset.add}`);
        const remove = e.target.closest('[data-remove]');
        if (remove) {
            const [orderId, itemKey] = remove.dataset.remove.split('|');
            return this.runAction('remove-photo', { orderId, itemKey }, `${orderId}|${itemKey}`);
        }
    }

    async onFileChange(e) {
        const input = e.target.closest('input[data-upload]');
        const file = input?.files?.[0];
        if (!file) return;
        const [orderId, itemKey] = input.dataset.upload.split('|');
        input.value = '';
        const busyKey = `${orderId}|${itemKey}`;
        this._busy.add(busyKey);
        this.render();
        try {
            const imageBase64 = await cpResizeImage(file);
            await this.runAction('upload-photo', { orderId, itemKey, imageBase64 }, busyKey);
        } catch (err) {
            this._busy.delete(busyKey);
            this.showToast(err?.message || 'העלאת התמונה נכשלה.');
        }
    }

    /** Serialized: one request in flight at a time so CMS patches never race. */
    runAction(eventName, detail, busyKey) {
        this._busy.add(busyKey);
        this.render();
        const run = this._queue.then(async () => {
            const requestId = `cp-${Date.now()}-${++this._seq}`;
            const result = await new Promise((resolve) => {
                const timer = setTimeout(() => {
                    this._waiters.delete(requestId);
                    resolve({ error: true, message: 'הפעולה ארכה יותר מדי זמן. נסו שוב.' });
                }, CP_ACTION_TIMEOUT_MS);
                this._waiters.set(requestId, (res) => { clearTimeout(timer); resolve(res); });
                this.dispatchEvent(new CustomEvent(eventName, { detail: { requestId, ...detail }, bubbles: true }));
            });
            this._busy.delete(busyKey);
            if (result.error) this.showToast(result.message || 'אירעה שגיאה. נסו שוב.');
            else this.applyPieces(result.orderId, result.pieces);
            this.render();
        });
        this._queue = run.catch((err) => console.error('[ceramic-photos] action failed:', err));
        return run;
    }

    applyPieces(orderId, pieces) {
        const order = this._session?.orders?.find((o) => o.orderId === orderId);
        if (order && Array.isArray(pieces)) order.pieces = pieces;
    }

    showToast(message) {
        this._toast = message;
        this.render();
        // Remove only the toast node — a full re-render could swap a file input while the picker is open.
        setTimeout(() => { this._toast = ''; this.querySelector('.cp-toast')?.remove(); }, 4000);
    }

    renderPiece(orderId, piece) {
        const busyKey = `${orderId}|${piece.key}`;
        const busy = this._busy.has(busyKey);
        const inputId = `cp-file-${cpEsc(orderId)}-${cpEsc(piece.key)}`.replace(/[^\w-]/g, '_');
        return `
            <div class="cp-piece">
                ${piece.refImage ? `<img class="cp-ref" src="${cpEsc(piece.refImage)}" alt="">` : ''}
                <div class="cp-label">${cpEsc(piece.label)}${piece.extra ? '<small>כלי נוסף</small>' : ''}</div>
                ${piece.photoUrl ? `<img class="cp-photo" src="${cpEsc(piece.photoUrl)}" alt="">` : ''}
                <div class="cp-actions">
                    <input class="cp-file" id="${inputId}" type="file" accept="image/*" data-upload="${cpEsc(busyKey)}">
                    <label class="cp-btn ${piece.photoUrl ? '' : 'primary'}" for="${inputId}" aria-disabled="${busy}">${busy ? 'שולח…' : (piece.photoUrl ? 'החלפה' : '📷 צילום')}</label>
                    ${(piece.photoUrl || piece.extra) ? `<button class="cp-btn danger" data-remove="${cpEsc(busyKey)}" ${busy ? 'disabled' : ''}>✕</button>` : ''}
                </div>
            </div>`;
    }

    renderOrder(order) {
        const total = order.pieces.length;
        const done = order.pieces.filter((p) => p.photoUrl).length;
        const open = this._expanded.has(order.orderId);
        const addBusy = this._busy.has(`add:${order.orderId}`);
        return `
            <div class="cp-order">
                <button class="cp-order-top" data-toggle="${cpEsc(order.orderId)}">
                    <span>${cpEsc(order.organizerName || 'הזמנה')}${order.orderNumber ? ` · #${cpEsc(order.orderNumber)}` : ''}</span>
                    <span class="cp-badge ${total && done === total ? 'done' : ''}">${done}/${total} צולמו</span>
                </button>
                ${open ? `
                <div class="cp-body">
                    ${order.pieces.map((p) => this.renderPiece(order.orderId, p)).join('')}
                    <button class="cp-btn cp-add" data-add="${cpEsc(order.orderId)}" ${addBusy ? 'disabled' : ''}>${addBusy ? 'מוסיף…' : '+ הוספת כלי'}</button>
                </div>` : ''}
            </div>`;
    }

    render() {
        let body;
        if (!this._session) {
            body = `<div class="cp-spinner"></div>`;
        } else if (this._session.error) {
            const loginLabel = this._session.code === 'NOT_LOGGED_IN' ? 'התחברות'
                : (this._session.code === 'ACCESS_DENIED' ? 'התחברות לחשבון אחר' : '');
            const loginBtn = loginLabel
                ? `<div style="margin-top:14px"><button type="button" class="cp-btn primary" data-login>${loginLabel}</button></div>`
                : '';
            body = `<div class="cp-msg bad">${cpEsc(this._session.message || 'הקישור אינו תקף.')}${loginBtn}</div>`;
        } else {
            const s = this._session;
            body = `
                <div class="cp-head">
                    <h1>${cpEsc(s.timeRange)} · ${cpEsc(s.workshopName)}</h1>
                    <div>${cpEsc(s.dateLabel)}</div>
                </div>
                ${(s.orders || []).map((o) => this.renderOrder(o)).join('') || '<div class="cp-msg bad">אין הזמנות לסדנה זו.</div>'}`;
        }
        this.innerHTML = `<div class="cp-wrap">${body}</div>${this._toast ? `<div class="cp-toast">${cpEsc(this._toast)}</div>` : ''}`;
    }
}

if (!customElements.get('ceramic-photos')) {
    customElements.define('ceramic-photos', CeramicPhotos);
}
