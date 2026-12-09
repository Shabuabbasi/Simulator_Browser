import { describe, expect, it } from "vitest";
import { buildFrameDocument, FRAME_SANDBOX, makeNonce, safeCss } from "./frameDocument";

const NONCE = "abcdefghijklmnopqrstuvwx";

describe("frame document", () => {
  it("is sandboxed for scripts only: no same-origin, no top navigation, no forms, no popups", () => {
    expect(FRAME_SANDBOX).toBe("allow-scripts");
    for (const forbidden of ["same-origin", "top-navigation", "forms", "popups", "modals", "downloads"]) {
      expect(FRAME_SANDBOX).not.toContain(forbidden);
    }
  });

  it("carries a CSP that allows no network and only our nonce'd script", () => {
    const doc = buildFrameDocument({ html: "<p>x</p>", css: "", nonce: NONCE });
    const csp = /Content-Security-Policy" content="([^"]+)"/.exec(doc)![1];
    expect(csp).toContain("default-src 'none'");
    expect(csp).toContain(`script-src 'nonce-${NONCE}'`);
    expect(csp).toContain("style-src 'unsafe-inline'");
    expect(csp).not.toMatch(/https?:|\*|unsafe-eval|script-src[^;]*unsafe-inline/);
    // the policy comes before any author content
    expect(doc.indexOf("Content-Security-Policy")).toBeLessThan(doc.indexOf("<p>x</p>"));
  });

  it("puts exactly one nonce'd script after the author's markup", () => {
    const doc = buildFrameDocument({ html: "<p>x</p>", css: "", nonce: NONCE });
    expect(doc.match(/<script/g)).toHaveLength(1);
    expect(doc.indexOf("<p>x</p>")).toBeLessThan(doc.indexOf(`<script nonce="${NONCE}">`));
  });

  it("cannot be broken out of through css", () => {
    const doc = buildFrameDocument({
      html: "",
      css: "p{color:red}</style><script>alert(1)</script><style>",
      nonce: NONCE,
    });
    expect(safeCss("a</style>b")).toBe("a/style>b");
    expect(doc.match(/<\/style>/g)).toHaveLength(2); // ours only
    expect(doc.match(/<script/g)).toHaveLength(1);
  });

  it("refuses to render without a real random nonce", () => {
    expect(() => buildFrameDocument({ html: "", css: "", nonce: "" })).toThrow();
    expect(() => buildFrameDocument({ html: "", css: "", nonce: "short" })).toThrow();
    expect(() => buildFrameDocument({ html: "", css: "", nonce: 'x"; script-src *; "aaaaaaaaaaaa' })).toThrow();
  });

  it("makes unguessable, distinct nonces", () => {
    const a = makeNonce();
    expect(a).toMatch(/^[A-Za-z0-9_-]{24}$/);
    expect(makeNonce()).not.toBe(a);
  });

  it("restores scroll via a number, never a string, and previews do not report anything", () => {
    const doc = buildFrameDocument({ html: "", css: "", nonce: NONCE, scrollY: 420 });
    expect(doc).toContain("var START = 420;");
    expect(buildFrameDocument({ html: "", css: "", nonce: NONCE, scrollY: Number.NaN })).toContain("var START = 0;");
    const preview = buildFrameDocument({ html: "", css: "", nonce: NONCE, interactive: false });
    expect(preview).toContain("var INTERACTIVE = false;");
  });
});

