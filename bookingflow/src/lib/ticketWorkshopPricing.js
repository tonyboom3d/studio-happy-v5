// Price logic for charms / jewelry. Each workshop has two Bookings services
// (weekday + weekend); ticket prices come from that service's variants.

export function resolveTicketWorkshopPricing(servicePricing, slot) {
  const entry = servicePricing?.[slot?.serviceId];
  if (!entry || typeof entry.solo !== 'number') return null;
  return {
    solo: entry.solo,
    parentChild: typeof entry.parentChild === 'number' ? entry.parentChild : entry.solo,
  };
}

export function computeTicketWorkshopPrice({ soloTickets, parentChildTickets }, pricing) {
  const soloUnitPrice = pricing?.solo || 0;
  const parentChildUnitPrice = pricing?.parentChild || soloUnitPrice;
  const numSolo = Math.max(0, Number(soloTickets) || 0);
  const numParentChild = Math.max(0, Number(parentChildTickets) || 0);
  const soloTotal = numSolo * soloUnitPrice;
  const parentChildTotal = numParentChild * parentChildUnitPrice;
  return {
    soloUnitPrice,
    parentChildUnitPrice,
    soloTotal,
    parentChildTotal,
    totalPrice: soloTotal + parentChildTotal,
  };
}
