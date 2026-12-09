/**
 * Containment layers on the client (the sanitiser on the server is layer 1):
 *
 *  2. The page lives in an <iframe sandbox="allow-scripts"> with NO
 *     allow-same-origin, so it gets an opaque origin: it cannot read or touch
 *     the browser around it, its cookies, storage, or the API.
 *  3. The document inside carries its own Content-Security-Policy that allows
 *     no network at all and no script except our bridge (matched by a nonce
 *     that is random per render and never visible to author markup).
 *
 * Nothing here ever puts author HTML into the React tree.
 */
export const FRAME_SANDBOX = "allow-scripts";

export interface FrameDocumentInput {
  html: string;
  css: string;
  nonce: string;
  scrollY?: number;
  /** Preview frames do not report navigation or scroll. */
  interactive?: boolean;
}

const BASE_CSS = `
  :root { color-scheme: light; }
  body { margin: 0; padding: 1.25rem 1.5rem 3rem; font: 16px/1.6 Georgia, "Times New Roman", serif; color: #1c1c1c; overflow-wrap: break-word; }
  a { color: #0645ad; cursor: pointer; }
  table { border-collapse: collapse; }
  th, td { border: 1px solid #c9c9c9; padding: .3rem .6rem; text-align: left; }
  pre { overflow-x: auto; }
`;

/** Plain, unprivileged script: reports link clicks and scroll, nothing else. */
function bridgeScript(scrollY: number, interactive: boolean): string {
  const start = Number.isFinite(scrollY) && scrollY > 0 ? Math.round(scrollY) : 0;
  return `(function () {
  var parentWin = window.parent;
  var START = ${start};
  var INTERACTIVE = ${interactive ? "true" : "false"};
  function send(message) { parentWin.postMessage(message, "*"); }
  document.addEventListener("click", function (event) {
    var node = event.target;
    while (node && node.nodeType === 1 && node.tagName !== "A") { node = node.parentNode; }
    if (!node || node.nodeType !== 1) { return; }
    var href = node.getAttribute("href");
    if (!href) { return; }
    event.preventDefault();
    if (href.charAt(0) === "#") {
      var target = document.getElementById(href.slice(1));
      if (target) { target.scrollIntoView(); }
      return;
    }
    if (INTERACTIVE) { send({ type: "navigate", href: href }); }
  }, true);
  document.addEventListener("auxclick", function (event) { event.preventDefault(); }, true);
  document.addEventListener("submit", function (event) { event.preventDefault(); }, true);
  if (INTERACTIVE) {
    var timer = 0;
    var report = function () { send({ type: "scroll", y: Math.round(window.scrollY) }); };
    window.addEventListener("scroll", function () { clearTimeout(timer); timer = setTimeout(report, 150); }, { passive: true });
    window.addEventListener("pagehide", report);
    window.addEventListener("load", function () {
      if (START > 0) { window.scrollTo(0, START); }
      send({ type: "ready" });
    });
  }
})();`;
}

/** Strip anything that could close our <style> or open a tag. Defence in depth: the server already scrubs CSS. */
export function safeCss(css: string): string {
  return css.replace(/</g, "");
}

export function buildFrameDocument({ html, css, nonce, scrollY = 0, interactive = true }: FrameDocumentInput): string {
  if (!/^[A-Za-z0-9+/=_-]{16,}$/.test(nonce)) throw new Error("A random nonce is required");
  const csp = [
    "default-src 'none'",
    "style-src 'unsafe-inline'",
    `script-src 'nonce-${nonce}'`,
    "base-uri 'none'",
    "form-action 'none'",
  ].join("; ");
  return (
    `<!doctype html><html><head><meta charset="utf-8">` +
    `<meta http-equiv="Content-Security-Policy" content="${csp}">` +
    `<style>${BASE_CSS}</style><style>${safeCss(css)}</style></head>` +
    `<body>${html}<script nonce="${nonce}">${bridgeScript(scrollY, interactive)}</script></body></html>`
  );
}

export function makeNonce(): string {
  const bytes = new Uint8Array(18);
  crypto.getRandomValues(bytes);
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_");
}

