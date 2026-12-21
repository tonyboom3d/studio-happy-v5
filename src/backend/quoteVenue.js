// Event venue (studio / outside) fields shared by admin edits and the customer signing form.
export const VENUE_TYPES = ['home', 'building', 'office'];
export const VENUE_FIELDS = ['venueMode', 'venueType', 'venueFloor', 'venueApartment', 'venueNotes', 'venueContactName', 'venueContactPhone'];

/** Legacy quotes without venueMode count as outside when they already carry an address. */
export const venueModeOf = (q) => q?.venueMode || (String(q?.eventAddress || '').trim() ? 'outside' : 'studio');

const txt = (v, max) => String(v ?? '').trim().slice(0, max);

/** Sanitised outside-venue input (customer form). Address maps to eventAddress. */
export function cleanVenue(input = {}) {
    return {
        venueType: txt(input.type, 20),
        eventAddress: txt(input.address, 200),
        venueFloor: txt(input.floor, 20),
        venueApartment: txt(input.apartment, 20),
        venueNotes: txt(input.notes, 300),
        venueContactName: txt(input.contactName, 120),
        venueContactPhone: txt(input.contactPhone, 30),
    };
}

/** Hebrew validation error, or '' when the outside-venue details are complete. */
export function venueError(v) {
    if (!VENUE_TYPES.includes(v.venueType)) return 'יש לבחור סוג מקום (בית פרטי / בניין / משרד).';
    if (v.venueContactName.length < 2) return 'יש להזין שם איש קשר במקום האירוע.';
    if (v.venueContactPhone.replace(/\D/g, '').length < 9) return 'יש להזין טלפון תקין של איש הקשר.';
    if (v.eventAddress.length < 3) return 'יש להזין כתובת מלאה למקום האירוע.';
    if (v.venueType !== 'home') {
        if (!v.venueApartment) return v.venueType === 'office' ? 'יש להזין מספר משרד.' : 'יש להזין מספר דירה.';
        if (!v.venueFloor) return 'יש להזין קומה.';
    }
    if (!v.venueNotes) return 'יש להזין הערות לכתובת (למשל קוד כניסה).';
    return '';
}
