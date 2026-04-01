export type TradeStatus =
  | 'OPEN'
  | 'PENDING_PHOTOS'
  | 'PENDING_VERIFY'
  | 'VERIFIED'
  | 'SHIPPING'
  | 'DONE'
  | 'CANCELLED'
  | 'EXPIRED';

const allowedTransitions: Record<TradeStatus, ReadonlySet<TradeStatus>> = {
  OPEN: new Set(['PENDING_PHOTOS', 'CANCELLED', 'EXPIRED']),
  PENDING_PHOTOS: new Set(['PENDING_VERIFY', 'CANCELLED']),
  PENDING_VERIFY: new Set(['VERIFIED', 'CANCELLED']),
  VERIFIED: new Set(['SHIPPING', 'CANCELLED']),
  SHIPPING: new Set(['DONE', 'CANCELLED']),
  DONE: new Set([]),
  CANCELLED: new Set([]),
  EXPIRED: new Set([])
};

export function canTransition(from: string, to: string): boolean {
  const f = from as TradeStatus;
  const t = to as TradeStatus;
  const set = allowedTransitions[f];
  if (!set) return false;
  return set.has(t);
}

export function assertTransition(from: string, to: string): void {
  if (!canTransition(from, to)) {
    throw new Error(`Invalid trade transition: ${from} -> ${to}`);
  }
}
