import wixEcomFrontend from 'wix-ecom-frontend';
import { local } from 'wix-storage-frontend';
import {
    createAndCheckout, getCourseSessions, getServicePricing,
} from 'backend/bookingService.web.js';

// Charms workshop ("סדנת צ׳ארמס") — weekday + weekend services on one calendar.
// IDs are local: a page can import only .web.js modules, not workshopServiceIds.js.
// Keep in sync with WORKSHOP_SERVICE_IDS.charms.
const CHARMS_SERVICE_ID = '19261a10-2de0-42dd-a241-ed2bdf960fc6';
const CHARMS_SERVICE_ID_LIST = [
    CHARMS_SERVICE_ID, // אמצע שבוע
    '06714046-860f-4f2e-a7cd-2d1c118e5385', // סופ״ש
];

const BOOKINGFLOW_IFRAME_SRC =
    'https://tonyboom3d.github.io/studio-happy-v5/?v=20261221-charms-jewelry#/charms';

// Published editor may still use the old element ID
function getHtmlFrame() {
    return [$w('#charmsOrderFlow'), $w('#htmlComponent1')].find((el) => typeof el.onMessage === 'function');
}

$w.onReady(function () {
    const mainIframe = getHtmlFrame();
    if (!mainIframe) {
        console.error('[Wix][charms] #charmsOrderFlow not found on page!');
        return;
    }
    mainIframe.src = BOOKINGFLOW_IFRAME_SRC;
    mainIframe.onMessage((event) => handleIframeMessage(event, mainIframe));
});

async function initData(iframe) {
    try {
        const [servicePricing, slots] = await Promise.all([
            getServicePricing(CHARMS_SERVICE_ID_LIST),
            getCourseSessions(new Date(), new Date(Date.now() + 365 * 24 * 60 * 60 * 1000), CHARMS_SERVICE_ID_LIST),
        ]);

        sendMessageToIframe(iframe, {
            type: 'WIX_DATA',
            slots,
            servicePricing,
            serviceId: CHARMS_SERVICE_ID,
        });
    } catch (err) {
        console.error('[Wix][charms] Failed to init data:', err?.message || err);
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
        console.error('[Wix][charms] Message handler error:', err?.message || err);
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
            console.warn('[Wix][charms] Failed to save session data:', e?.message);
        }

        await wixEcomFrontend.navigateToCheckoutPage(result.checkoutId, {
            skipDeliveryStep: true,
            hideContinueBrowsingButton: false,
            overrideContinueBrowsingUrl: 'https://www.studiohappy.art/charms-order-flow',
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
        const slots = await getCourseSessions(start, end, CHARMS_SERVICE_ID_LIST);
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
