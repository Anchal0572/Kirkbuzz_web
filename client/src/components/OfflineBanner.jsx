export function OfflineBanner({ isDisconnected, catchingUp, missedCount }) {
  if (!isDisconnected && !catchingUp) return null;

  if (isDisconnected) {
    return (
      <div
        role="status"
        aria-live="polite"
        className="w-full rounded-lg border border-amber-500/40 bg-amber-950/70 px-3 py-2 text-xs font-medium text-amber-200 flex items-center justify-between gap-2"
      >
        <span>Offline / Disconnected — Reconnecting to live feed...</span>
      </div>
    );
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className="w-full rounded-lg border border-emerald-500/40 bg-emerald-950/70 px-3 py-2 text-xs font-medium text-emerald-200"
    >
      You missed {missedCount} balls - Catching up...
    </div>
  );
}
