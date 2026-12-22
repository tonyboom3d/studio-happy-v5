import wixEcomFrontend from 'wix-ecom-frontend';
import { local } from 'wix-storage-frontend';
import {
    createAndCheckout, getCourseSessions, getServicePricing,
} from 'backend/bookingService.web.js';

// Ceramics Workshop ("סדנת קרמיקה") plus Friday and weekend services.
// IDs are local: a page can import only .web.js modules, not workshopServiceIds.js.
// Keep in sync with WORKSHOP_SERVICE_IDS.ceramics.
const CERAMICS_SERVICE_ID = 'ad89914a-1845-48c6-804d-544cd17f179b';
const CERAMICS_SERVICE_ID_LIST = [
    CERAMICS_SERVICE_ID,
    'e32fde41-610e-40b1-97d4-9debbe11f35e', // סופ"ש
    '3a17b10a-0862-4b22-9480-2b5d7b0582cd', // שישי
];

// GitHub Pages caches index.html — bump v= when bookingflow changes.
const BOOKINGFLOW_IFRAME_SRC =
    'https://tonyboom3d.github.io/studio-happy-v5/?v=20261117-sketch-shapes3#/ceramics';

// Published editor may still use the old element ID
function getHtmlFrame() {
    return [$w('#ceramicOrderFlow'), $w('#htmlComponent1')].find((el) => typeof el.onMessage === 'function');
}

$w.onReady(function () {
    const mainIframe = getHtmlFrame();
    if (!mainIframe) {
        console.error('[Wix][ceramics] #ceramicOrderFlow not found on page!');
        return;
    }
    mainIframe.src = BOOKINGFLOW_IFRAME_SRC;
    mainIframe.onMessage((event) => handleIframeMessage(event, mainIframe));
});

/**
 * שליחת נתונים ראשוניים (זמנים, מחירים) ל-iframe — אין קטלוג לסדנת קרמיקה
 */
async function initData(iframe) {
    try {
        const [servicePricing, slots] = await Promise.all([
            getServicePricing(CERAMICS_SERVICE_ID_LIST),
            getCourseSessions(new Date(), new Date(Date.now() + 365 * 24 * 60 * 60 * 1000), CERAMICS_SERVICE_ID_LIST),
        ]);

        // console.log('[Wix][ceramics] Backend Data:', {
//             slotsCount: slots?.length ?? 0,
//             servicePricing,
//         });

        sendMessageToIframe(iframe, {
            type: 'WIX_DATA',
            slots,
            servicePricing,
            serviceId: CERAMICS_SERVICE_ID,
        });
    } catch (err) {
        console.error('[Wix][ceramics] Failed to init data:', err?.message || err);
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
        console.error('[Wix][ceramics] Message handler error:', err?.message || err);
    }
}

/**
 * טיפול בשליחת הזמנה מה-iframe
 */
async function handleBookingSubmit(bookingData, iframe) {
    try {
        const slots = bookingData.selectedSlot
            ? [bookingData.selectedSlot]
            : bookingData.selected_slots || [];

        const orderData = {
            participants: bookingData.participants || 0,
            parentChildTickets: bookingData.parentChildTickets || 0,
            extraItems: bookingData.extraItems || 0,
            slots: slots,
            totalSessions: 1,
            products: [],
            userDetails: bookingData.userDetails || bookingData.customerInfo || {
                name: bookingData.name || bookingData.full_name || '',
                phone: bookingData.phone || '',
                email: bookingData.email || '',
            },
        };

        const result = await createAndCheckout(orderData);

        if (!result?.checkoutId) {
            throw new Error('No checkout ID returned');
        }

        try {
            local.setItem('workshop_order_id', result.workshopOrderId);
        } catch (e) {
            console.warn('[Wix][ceramics] Failed to save session data:', e?.message);
        }

        const checkoutOptions = {
            skipDeliveryStep: true,
            hideContinueBrowsingButton: false,
            overrideContinueBrowsingUrl: 'https://www.studiohappy.art/booking-flow-ceramics',
        };

        await wixEcomFrontend.navigateToCheckoutPage(result.checkoutId, checkoutOptions);

    } catch (err) {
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

        const slots = await getCourseSessions(start, end, CERAMICS_SERVICE_ID_LIST);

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
