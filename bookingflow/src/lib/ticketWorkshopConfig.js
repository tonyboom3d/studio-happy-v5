// Charms / jewelry booking flows — same accordion UI as ceramics, with
// per-service weekday vs weekend pricing (יחיד / הורה וילד). No extra-item add-on.

export const TICKET_WORKSHOPS = {
  charms: {
    key: 'charms',
    route: '/charms',
    title: 'סדנת צ׳ארמס',
    loadingText: 'טוען סדנת צ׳ארמס',
    headerSubtitle: 'הזמנת סדנת צ׳ארמס',
    itemSingular: 'תכשיט',
    itemPlural: 'תכשיטים',
    summaryNote: 'בסדנה תיצרו תכשיט צ׳ארמי בעיצוב אישי. המחיר כולל את חומרי הסדנה.',
    logPrefix: 'Charms',
  },
  jewelry: {
    key: 'jewelry',
    route: '/jewelry',
    title: 'סדנת תכשיטים',
    loadingText: 'טוען סדנת תכשיטים',
    headerSubtitle: 'הזמנת סדנת תכשיטים',
    itemSingular: 'תכשיט',
    itemPlural: 'תכשיטים',
    summaryNote: 'בסדנה תיצרו תכשיט צבעוני בעיצוב אישי. המחיר כולל את חומרי הסדנה.',
    logPrefix: 'Jewelry',
  },
};

export function getTicketWorkshopConfig(workshopKey) {
  return TICKET_WORKSHOPS[workshopKey] || TICKET_WORKSHOPS.jewelry;
}
