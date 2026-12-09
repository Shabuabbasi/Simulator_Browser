/**
 * Addresses are the only thing typed into the address bar and the only thing
 * a site author can link to. They look like `tidepool.zz`: one or more
 * lowercase alphanumeric groups joined by single hyphens, then `.zz`.
 *
 * The server is the single authority on what an address is. The client sends
 * whatever the user typed and the server decides.
 */
export const ADDRESS_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*\.zz$/;
export const ADDRESS_SCHEME = 'zz://';
export const MAX_RAW_ADDRESS_LENGTH = 200;

export interface ParsedAddress {
  /** Normalised address when valid; the (trimmed, truncated) typed text when not. */
  address: string;
  valid: boolean;
}

export function isValidAddress(address: string): boolean {
  return address.length <= 253 && ADDRESS_PATTERN.test(address);
}

/**
 * Trim, lowercase, drop an optional `zz://` prefix and trailing slashes.
 * Anything that is still not a valid address (other schemes, extra labels,
 * spaces, empty input) is invalid; navigating to it lands on a "nowhere" page
 * that remembers what was typed.
 */
export function parseAddress(input: unknown): ParsedAddress {
  const typed = String(input ?? '')
    .trim()
    .slice(0, MAX_RAW_ADDRESS_LENGTH);
  let candidate = typed.toLowerCase();
  if (candidate.startsWith(ADDRESS_SCHEME)) {
    candidate = candidate.slice(ADDRESS_SCHEME.length);
  }
  candidate = candidate.replace(/\/+$/, '');
  if (isValidAddress(candidate)) {
    return { address: candidate, valid: true };
  }
  return { address: typed, valid: false };
}
