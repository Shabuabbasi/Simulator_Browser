export type BridgeMessage =
  | { type: "navigate"; href: string }
  | { type: "scroll"; y: number }
  | { type: "ready" };

const MAX_HREF = 2000;

/**
 * Messages come from a frame we do not control. Accept only these exact
 * shapes; anything else is dropped. The caller must separately check that
 * event.source is the frame's own window.
 */
export function parseBridgeMessage(data: unknown): BridgeMessage | null {
  if (typeof data !== "object" || data === null) return null;
  const m = data as Record<string, unknown>;
  if (m.type === "navigate" && typeof m.href === "string" && m.href.length > 0 && m.href.length <= MAX_HREF) {
    return { type: "navigate", href: m.href };
  }
  if (m.type === "scroll" && typeof m.y === "number" && Number.isFinite(m.y) && m.y >= 0 && m.y < 1e8) {
    return { type: "scroll", y: Math.round(m.y) };
  }
  if (m.type === "ready") return { type: "ready" };
  return null;
}
