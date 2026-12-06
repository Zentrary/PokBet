// Only clear a persisted request on an unambiguous business rejection. Network,
// gateway, cancellation, internal database errors and mismatched replays remain
// recoverable: any of them could otherwise hide a committed transaction.
const rejectionMessages = new Set([
  'AUTH_REQUIRED', 'ACCOUNT_INACTIVE', 'AGE_RESTRICTED', 'GAME_DISABLED',
  'DAILY_LIMIT_REACHED', 'LEGAL_CONFIRMATION_REQUIRED', 'INVALID_GAME',
  'INVALID_CHOICE', 'IDEMPOTENCY_REQUIRED', 'POINTS_BELOW_MIN',
  'STAKE_ABOVE_MAX', 'INSUFFICIENT_POINTS',
]);
export function isDefinitiveBetRejection(error: { code?: string; message?: string } | null): boolean {
  return Boolean(error && ['22023', '42501', '42901', 'P0001'].includes(error.code ?? '') && rejectionMessages.has(error.message ?? ''));
}
export function secureRoundId(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
}
