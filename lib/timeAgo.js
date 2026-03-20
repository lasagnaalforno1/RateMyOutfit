/**
 * Returns a short relative time string from an ISO / Postgres timestamptz value.
 * Safe across all Expo / React Native targets — does not use Intl.RelativeTimeFormat
 * or any locale-sensitive API.
 *
 * Examples: "4s", "12m", "3h", "2d", "1w", "4mo", "2y"
 */
export function timeAgo(iso) {
  if (!iso) return '';

  // Normalise Postgres timestamptz variants that some Android JS engines cannot parse:
  //   "2025-03-07 10:00:00.123456+00"   → space before time part
  //   "2025-03-07T10:00:00+00"           → offset without colon
  const normalised = String(iso)
    .replace(' ', 'T')                      // space → T separator
    .replace(/(\.\d+)/, '')                 // strip sub-second precision
    .replace(/([+-]\d{2})$/, '$1:00');      // +00 → +00:00

  const ms = Date.parse(normalised);
  if (isNaN(ms)) return '';

  const diff = Math.floor((Date.now() - ms) / 1000);
  if (diff < 0)   return 'now';
  if (diff < 60)  return `${diff}s`;
  if (diff < 3600)              return `${Math.floor(diff / 60)}m`;
  if (diff < 86_400)            return `${Math.floor(diff / 3600)}h`;
  if (diff < 7 * 86_400)        return `${Math.floor(diff / 86_400)}d`;
  if (diff < 30 * 86_400)       return `${Math.floor(diff / (7 * 86_400))}w`;
  if (diff < 365 * 86_400)      return `${Math.floor(diff / (30 * 86_400))}mo`;
  return `${Math.floor(diff / (365 * 86_400))}y`;
}
