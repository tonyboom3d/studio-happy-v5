import wixEcomFrontend from 'wix-ecom-frontend';
import { local } from 'wix-storage-frontend';
import {
    createAndCheckout, getCourseSessions, getServicePricing,
} from 'backend/bookingService.web.js';

// Jewelry workshop ("סדנת תכשיטים") — weekday + weekend services on one calendar.
// IDs are local: a page can import only .web.js modules, not workshopServiceIds.js.
// Keep in sync with WORKSHOP_SERVICE_IDS.jewelry.
const JEWELRY_SERVICE_ID = '7e695ead-0363-4ede-9519-c2649674d2d4';
const JEWELRY_SERVICE_ID_LIST = [
    JEWELRY_SERVICE_ID, // אמצע שבוע
    'e3190974-9abc-4c6f-970f-98dad6032553', // סופש
];

const BOOKINGFLOW_IFRAME_SRC =
    'https://tonyboom3d.github.io/studio-happy-v5/?v=20261221-charms-jewelry#/jewelry';

// Published editor may still use the old element ID
function getHtmlFrame() {
    return [$w('#tahshitimOrderFlow'), $w('#htmlComponent1')].find((el) => typeof el.onMessage === 'function');
}

$w.onReady(function () {
    const mainIframe = getHtmlFrame();
    if (!mainIframe) {
        console.error('[Wix][jewelry] #tahshitimOrderFlow not found on page!');
        return;
    }
    mainIframe.src = BOOKINGFLOW_IFRAME_SRC;
    mainIframe.onMessage((event) => handleIframeMessage(event, mainIframe));
});

async function initData(iframe) {
    try {
        const [servicePricing, slots] = await Promise.all([
            getServicePricing(JEWELRY_SERVICE_ID_LIST),
            getCourseSessions(new Date(), new Date(Date.now() + 365 * 24 * 60 * 60 * 1000), JEWELRY_SERVICE_ID_LIST),
        ]);

        sendMessageToIframe(iframe, {
            type: 'WIX_DATA',
            slots,
            servicePricing,
            serviceId: JEWELRY_SERVICE_ID,
        });
    } catch (err) {
        console.error('[Wix][jewelry] Failed to init data:', err?.message || err);
    }
}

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
        console.error('[Wix][jewelry] Message handler error:', err?.message || err);
    }
}

async function handleBookingSubmit(bookingData, iframe) {
    try {
        const slots = bookingData.selectedSlot
            ? [bookingData.selectedSlot]
            : bookingData.selected_slots || [];

        const orderData = {
            participants: bookingData.participants || 0,
            parentChildTickets: bookingData.parentChildTickets || 0,
            extraItems: 0,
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
            console.warn('[Wix][jewelry] Failed to save session data:', e?.message);
        }

        await wixEcomFrontend.navigateToCheckoutPage(result.checkoutId, {
            skipDeliveryStep: true,
            hideContinueBrowsingButton: false,
            overrideContinueBrowsingUrl: 'https://www.studiohappy.art/tahshitim-order-flow',
        });
    } catch (err) {
        sendMessageToIframe(iframe, {
            type: 'BOOKING_ERROR',
            error: err.message || 'Booking failed'
        });
    }
}

async function handleSlotFetch(dateRange, iframe) {
    try {
        const start = new Date(dateRange.start);
        const end = new Date(dateRange.end);
        const slots = await getCourseSessions(start, end, JEWELRY_SERVICE_ID_LIST);
        sendMessageToIframe(iframe, {
            type: 'WIX_SLOTS',
            slots: slots
        });
    } catch (err) {}
}

function sendMessageToIframe(iframe, message) {
    try {
        iframe.postMessage(message);
    } catch (err) {}
}
