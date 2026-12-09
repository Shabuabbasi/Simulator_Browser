import { describe, expect, it } from "vitest";
import { parseBridgeMessage } from "./bridge";

describe("bridge messages", () => {
  it("accepts the three known shapes", () => {
    expect(parseBridgeMessage({ type: "navigate", href: "zz://tidepool.zz" })).toEqual({ type: "navigate", href: "zz://tidepool.zz" });
    expect(parseBridgeMessage({ type: "scroll", y: 120.4 })).toEqual({ type: "scroll", y: 120 });
    expect(parseBridgeMessage({ type: "ready" })).toEqual({ type: "ready" });
  });

  it.each([
    null,
    undefined,
    "navigate",
    42,
    [],
    {},
    { type: "navigate" },
    { type: "navigate", href: "" },
    { type: "navigate", href: 5 },
    { type: "navigate", href: "x".repeat(2001) },
    { type: "scroll", y: -1 },
    { type: "scroll", y: "10" },
    { type: "scroll", y: Number.POSITIVE_INFINITY },
    { type: "eval", code: "alert(1)" },
    { type: "__proto__", href: "x" },
  ])("drops %j", (data) => {
    expect(parseBridgeMessage(data)).toBeNull();
  });

  it("drops extra fields so nothing unexpected flows through", () => {
    expect(parseBridgeMessage({ type: "navigate", href: "a.zz", extra: "<img>" })).toEqual({ type: "navigate", href: "a.zz" });
  });
});
