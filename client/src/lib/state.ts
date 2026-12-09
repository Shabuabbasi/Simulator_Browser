/** The derived states of the brief. None of these are stored. */
export type BrowserState = "typed" | "loading" | "shown" | "in-history" | "nowhere";

export function deriveState(input: {
  busy: boolean;
  draft: string;
  shownAddress: string;
  kind: "page" | "nowhere" | "search" | null;
  priorVisits: number;
}): BrowserState {
  if (input.busy) return "loading";
  if (input.draft.trim() !== input.shownAddress.trim()) return "typed";
  if (input.kind === "nowhere") return "nowhere";
  if (input.kind === "page" && input.priorVisits > 0) return "in-history";
  return "shown";
}

export const STATE_LABEL: Record<BrowserState, string> = {
  typed: "Typed, press Enter to go",
  loading: "Loading",
  shown: "Shown",
  "in-history": "Shown, been here before",
  nowhere: "Nowhere",
};
