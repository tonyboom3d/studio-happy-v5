import wixEcomFrontend from 'wix-ecom-frontend';
import { local } from 'wix-storage-frontend';
import {
    createAndCheckout, getCourseSessions, getServicePricing, getProductsCatalog,
} from 'backend/bookingService.web.js';

// Candles Workshop ("סדנת נרות") Service IDs — thin Velo bridge for the
// "candels" React route. Kept separate from the Tufting page so the
// Tufting flow is never touched by this file.
const CANDLES_SERVICE_IDS = {
    a: 'eb8fec0e-5d04-48a3-a795-e3e8051d07da',
    b: 'f0f6e447-02d8-4808-80ba-3c380ce9eae8',
    limited: '925f55fc-521d-43e7-a679-53d243e65268', // slots only through 2026-10-29
    halloween: 'fd10d533-734f-4ef8-a69b-c8dad0dbf23d', // 2026-10-31 and 2026-11-01 only
};
const CANDLES_SERVICE_ID_LIST = Object.values(CANDLES_SERVICE_IDS);

// GitHub Pages caches index.html aggressively — bump v= when bookingflow changes.
const BOOKINGFLOW_IFRAME_SRC =
    'https://tonyboom3d.github.io/studio-happy-v5/?v=20261117-sketch-shapes3#/candels';

// Published editor may still use the old element ID
function getHtmlFrame() {
    return [$w('#candelsOrderFlow'), $w('#htmlComponent1')].find((el) => typeof el.onMessage === 'function');
}

$w.onReady(function () {
    const mainIframe = getHtmlFrame();
    if (!mainIframe) {
        console.error('[Wix][candels] #candelsOrderFlow not found on page!');
        return;
    }
    mainIframe.src = BOOKINGFLOW_IFRAME_SRC;
    mainIframe.onMessage((event) => handleIframeMessage(event, mainIframe));
});

/**
 * שליחת נתונים ראשוניים (זמנים, מחירים, קטלוג כוסות) ל-iframe
 */
function settledValue(label, result) {
    if (result.status === 'fulfilled') return result.value;
    console.error(`[Wix][candels] ${label} failed:`, result.reason?.message || result.reason);
    return undefined;
}

async function initData(iframe) {
    try {
        const [pricingResult, slotsResult, productsResult] = await Promise.allSettled([
            getServicePricing(CANDLES_SERVICE_ID_LIST),
            getCourseSessions(new Date(), new Date(Date.now() + 365 * 24 * 60 * 60 * 1000), CANDLES_SERVICE_ID_LIST),
            getProductsCatalog(CANDLES_SERVICE_IDS.a),
        ]);

        const servicePricing = settledValue('getServicePricing', pricingResult) || {};
        const slots = settledValue('getCourseSessions', slotsResult) || [];
        const products = settledValue('getProductsCatalog', productsResult) || [];

        sendMessageToIframe(iframe, {
            type: 'WIX_DATA',
            slots,
            servicePricing,
            serviceIds: CANDLES_SERVICE_IDS,
            products,
        });
    } catch (err) {
        console.error('[Wix][candels] Failed to init data:', err?.message || err);
    }
}

/**
 * טיפול בהודעות מה-iframe
 */
async function handleIframeMessage(event, iframe) {
    const data = event.data;
    if (!data || !data.type) return;

    try {
        switch (data.type) {
            case 'REQUEST_DATA':
                await initData(iframe);
                break;

            case 'BOOKING_SUBMIT':
                await handleBookingSubmit(data.data, iframe);
                break;

            case 'BOOKING_PROGRESS':
                break;

            case 'FETCH_SLOTS':
                await handleSlotFetch(data.data, iframe);
                break;

            default:
                break;
        }
    } catch (err) {
        console.error('[Wix][candels] Message handler error:', err?.message || err);
    }
}

/**
 * טיפול בשליחת הזמנה מה-iframe (כולל הכוסות שנבחרו)
 */
async function handleBookingSubmit(bookingData, iframe) {
    const slot = bookingData?.selectedSlot || bookingData?.selected_slots?.[0] || null;
    console.log('[Wix][candels][checkout] BOOKING_SUBMIT received', JSON.stringify({
        adults: bookingData?.adults,
        children: bookingData?.children,
        extraCandles: bookingData?.extraCandles || 0,
        sessionId: slot?.sessionId || slot?.slot_id || null,
        serviceId: slot?.serviceId || null,
        products: (bookingData?.products || bookingData?.selectedProducts || []).length,
    }));

    try {
        const slots = bookingData.selectedSlot
            ? [bookingData.selectedSlot]
            : bookingData.selected_slots || [];

        const orderData = {
            participants: (bookingData.adults || 0) + (bookingData.children || 0) || 1,
            adults: bookingData.adults,
            children: bookingData.children,
            extraCandles: bookingData.extraCandles || 0,
            slots: slots,
            totalSessions: 1,
            products: bookingData.products || bookingData.selectedProducts || [],
            userDetails: bookingData.userDetails || bookingData.customerInfo || {
                name: bookingData.name || bookingData.full_name || '',
                phone: bookingData.phone || '',
                email: bookingData.email || '',
            },
        };

        console.log('[Wix][candels][checkout] calling createAndCheckout');
        const result = await createAndCheckout(orderData);
        console.log('[Wix][candels][checkout] createAndCheckout result', JSON.stringify({
            checkoutId: result?.checkoutId || null,
            workshopOrderId: result?.workshopOrderId || null,
            bookingIds: result?.bookingIds || null,
        }));

        if (!result?.checkoutId) {
            throw new Error('No checkout ID returned');
        }

        try {
            local.setItem('workshop_order_id', result.workshopOrderId);
        } catch (e) {
            console.warn('[Wix][candels] Failed to save session data:', e?.message);
        }

        const checkoutOptions = {
            skipDeliveryStep: true,
            hideContinueBrowsingButton: false,
            overrideContinueBrowsingUrl: 'https://www.studiohappy.art/booking-flow-candels',
        };

        console.log('[Wix][candels][checkout] navigateToCheckoutPage', result.checkoutId);
        await wixEcomFrontend.navigateToCheckoutPage(result.checkoutId, checkoutOptions);
        console.log('[Wix][candels][checkout] navigateToCheckoutPage resolved', result.checkoutId);

    } catch (err) {
        console.error('[Wix][candels][checkout] FAILED', err?.message || err, err?.stack || '');
        sendMessageToIframe(iframe, {
            type: 'BOOKING_ERROR',
            error: err.message || 'Booking failed'
        });
    }
}

/**
 * שליפת זמנים זמינים לטווח תאריכים
 */
async function handleSlotFetch(dateRange, iframe) {
    try {
        const start = new Date(dateRange.start);
        const end = new Date(dateRange.end);

        const slots = await getCourseSessions(start, end, CANDLES_SERVICE_ID_LIST);

        sendMessageToIframe(iframe, {
            type: 'WIX_SLOTS',
            slots: slots
        });
    } catch (err) {}
}

/**
 * שליחת הודעה ל-iframe באמצעות Wix API
 */
function sendMessageToIframe(iframe, message) {
    try {
        iframe.postMessage(message);
    } catch (err) {}
}
