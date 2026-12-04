export function isOrderDispatched(status?: string): boolean {
  return ['picked up', 'out for delivery', 'shipped', 'dispatched'].includes(String(status).trim().toLowerCase());
}

export function getOrderTrackingStage(status?: string): number {
  const normalized = String(status).trim().toLowerCase();
  if (normalized === 'delivered') return 4;
  if (isOrderDispatched(status)) return 3;
  if (['ready', 'ready for pickup', 'rider assigned'].includes(normalized)) return 2;
  if (normalized === 'packed') return 1;
  return 0;
}
