import { describe, expect, it } from "vitest";
import { highlight } from "./highlight";
import { deriveState } from "./state";

describe("highlight", () => {
  it("splits text into runs without ever producing markup", () => {
    const segs = highlight("Anemones and starfish cling to rocks", "starfish");
    expect(segs).toEqual([
      { text: "Anemones and ", match: false },
      { text: "starfish", match: true },
      { text: " cling to rocks", match: false },
    ]);
  });

  it("matches stems so plurals highlight", () => {
    const hit = highlight("hermit crabs scuttle", "crab").filter((s) => s.match);
    expect(hit.map((s) => s.text)).toEqual(["crabs"]);
    expect(highlight("many pools here", "pool").some((s) => s.match && s.text === "pools")).toBe(true);
  });

  it("treats regex characters in the query as plain text", () => {
    expect(() => highlight("a (b) [c]", "(b) [c] .* \\")).not.toThrow();
    expect(highlight("nothing", "")).toEqual([{ text: "nothing", match: false }]);
  });

  it("keeps hostile text as text", () => {
    const segs = highlight("<img src=x onerror=alert(1)> salt", "salt");
    expect(segs.map((s) => s.text).join("")).toBe("<img src=x onerror=alert(1)> salt");
  });
});

describe("deriveState", () => {
  const base = { busy: false, draft: "a.zz", shownAddress: "a.zz", kind: "page" as const, priorVisits: 0 };
  it("derives each state from what is on screen", () => {
    expect(deriveState({ ...base, busy: true })).toBe("loading");
    expect(deriveState({ ...base, draft: "b.zz" })).toBe("typed");
    expect(deriveState(base)).toBe("shown");
    expect(deriveState({ ...base, priorVisits: 2 })).toBe("in-history");
    expect(deriveState({ ...base, kind: "nowhere" })).toBe("nowhere");
  });
});
