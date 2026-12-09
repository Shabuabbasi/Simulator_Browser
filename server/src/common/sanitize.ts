import sanitizeHtml from 'sanitize-html';
import { Parser } from 'htmlparser2';
import { isValidAddress, ADDRESS_SCHEME } from './address';

/**
 * Containment layer 1 of 3 (the others are the sandboxed iframe and the CSP
 * that wraps every page in the client).
 *
 * Author markup is run through an allow-list parser (never regexes on the
 * markup itself). The output has:
 *   - no script, frames, objects, forms, inputs, images, svg, meta/base/link
 *   - no event-handler attributes (only an attribute allow-list survives)
 *   - hrefs rewritten to either `#fragment`, `zz://address`, or an inert
 *     http(s) url that can only ever lead to a "nowhere" page
 *   - <style> blocks lifted out of the body and scrubbed separately into `css`
 *
 * What authors lose: scripts, forms, images/media, embeds, external assets.
 * What they keep: prose, headings, lists, tables, links, classes and CSS.
 */

export const MAX_HTML_LENGTH = 100_000;

export interface SanitizedPage {
  title: string;
  /** Sanitised body fragment, safe to place in the frame template. */
  html: string;
  /** Scrubbed author CSS, placed in a <style> by the frame template. */
  css: string;
  /** Plain text of the body, used for search. */
  text: string;
}

const ALLOWED_TAGS = [
  'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'p', 'br', 'hr', 'div', 'span', 'a',
  'ul', 'ol', 'li', 'dl', 'dt', 'dd', 'blockquote', 'pre', 'code', 'em',
  'strong', 'b', 'i', 'u', 's', 'small', 'sub', 'sup', 'mark', 'abbr', 'cite',
  'q', 'kbd', 'samp', 'var', 'del', 'ins', 'time', 'table', 'thead', 'tbody',
  'tfoot', 'tr', 'th', 'td', 'caption', 'colgroup', 'col', 'figure',
  'figcaption', 'section', 'article', 'aside', 'header', 'footer', 'nav',
  'main', 'address', 'details', 'summary',
];

// Tags whose *content* is dropped along with the tag.
const DROP_WITH_CONTENT = [
  'script', 'style', 'textarea', 'option', 'xmp', 'noscript', 'title', 'head',
  'svg', 'math', 'template', 'iframe', 'object', 'embed', 'select', 'audio',
  'video', 'canvas', 'applet', 'frameset', 'noframes', 'plaintext', 'form',
];

const GLOBAL_ATTRIBUTES = ['class', 'id', 'style', 'title', 'lang', 'dir'];

const ID_OR_CLASS_SAFE = /^[A-Za-z0-9_:.\- ]*$/;

/** Scrub a CSS string so it cannot load anything or break out of <style>. */
export function scrubCss(input: string): string {
  return input
    .replace(/\/\*[\s\S]*?\*\//g, '') // comments first, so `u/**/rl(` cannot hide
    .replace(/\\/g, '') // escapes can spell `url(` or `</style>`
    .replace(/</g, '') // nothing can open or close a tag
    .replace(/@import[^;{}]*;?/gi, '')
    .replace(/@namespace[^;{}]*;?/gi, '')
    .replace(/\burl\s*\(/gi, 'blocked(')
    .replace(/\bimage-set\s*\(/gi, 'blocked(')
    .replace(/\bsrc\s*\(/gi, 'blocked(')
    .replace(/\bexpression\s*\(/gi, 'blocked(')
    .replace(/-moz-binding/gi, 'blocked')
    .replace(/\bbehavior\s*:/gi, 'blocked:')
    .replace(/javascript\s*:/gi, 'blocked:')
    .trim();
}

function cleanHref(value: string | undefined): string | undefined {
  if (!value) return undefined;
  // Browsers ignore tabs/newlines/control characters inside a scheme, so
  // `java\nscript:` is a real attack. Compare on a stripped copy.
  // eslint-disable-next-line no-control-regex
  const compact = value.replace(/[\u0000-\u0020\u007f-\u009f]+/g, '').trim();
  if (!compact) return undefined;
  if (/^#[A-Za-z0-9_\-:.]*$/.test(compact)) return compact;
  const lower = compact.toLowerCase();
  const bare = lower.startsWith(ADDRESS_SCHEME) ? lower.slice(ADDRESS_SCHEME.length) : lower;
  const withoutSlash = bare.replace(/\/+$/, '');
  if (isValidAddress(withoutSlash)) return `${ADDRESS_SCHEME}${withoutSlash}`;
  // Real-looking web links are kept, but are inert: the frame cannot navigate
  // and the browser sends them to "nowhere".
  if (/^https?:\/\/[^\s"'<>`]{1,500}$/i.test(compact)) return compact;
  return undefined;
}

/** Collect the title (<title>, else first <h1>) and any <style> text. */
function extractMeta(raw: string): { title: string; styles: string[] } {
  let titleTag = '';
  let h1 = '';
  const styles: string[] = [];
  const open: string[] = [];
  let inTitle = false;
  let inH1 = false;
  let seenH1 = false;
  let seenTitle = false;
  const parser = new Parser({
    onopentag(name) {
      open.push(name);
      if (name === 'title' && !seenTitle) { inTitle = true; seenTitle = true; }
      if (name === 'h1' && !seenH1) { inH1 = true; seenH1 = true; }
      if (name === 'style') styles.push('');
    },
    ontext(text) {
      const current = open[open.length - 1];
      if (current === 'style') styles[styles.length - 1] += text;
      else if (inTitle) titleTag += text;
      else if (inH1) h1 += text;
    },
    onclosetag(name) {
      open.pop();
      if (name === 'title') inTitle = false;
      if (name === 'h1') inH1 = false;
    },
  });
  parser.write(raw);
  parser.end();
  const squash = (s: string) => s.replace(/\s+/g, ' ').trim();
  return { title: squash(titleTag) || squash(h1), styles };
}

function htmlToText(html: string): string {
  let out = '';
  const parser = new Parser({
    ontext(text) { out += text; },
    onclosetag(name) { if (/^(p|div|li|h[1-6]|br|tr|section|article|blockquote)$/.test(name)) out += ' '; },
    onopentag(name) { if (name === 'br') out += ' '; },
  });
  parser.write(html);
  parser.end();
  return out.replace(/\s+/g, ' ').trim();
}

export function sanitizePage(raw: string, fallbackTitle = ''): SanitizedPage {
  const { title, styles } = extractMeta(raw);

  const html = sanitizeHtml(raw, {
    allowedTags: ALLOWED_TAGS,
    allowedAttributes: {
      '*': GLOBAL_ATTRIBUTES,
      a: ['href'],
      td: ['colspan', 'rowspan'],
      th: ['colspan', 'rowspan', 'scope'],
      ol: ['start', 'type'],
      time: ['datetime'],
      details: ['open'],
    },
    allowedSchemes: ['zz', 'http', 'https'],
    allowProtocolRelative: false,
    disallowedTagsMode: 'discard',
    nonTextTags: DROP_WITH_CONTENT,
    transformTags: {
      '*': (tagName, attribs) => {
        const next = { ...attribs };
        if (next.style !== undefined) {
          const scrubbed = scrubCss(next.style);
          if (scrubbed) next.style = scrubbed; else delete next.style;
        }
        for (const key of ['id', 'class'] as const) {
          if (next[key] !== undefined && !ID_OR_CLASS_SAFE.test(next[key])) delete next[key];
        }
        return { tagName, attribs: next };
      },
      a: (tagName, attribs) => {
        const next = { ...attribs };
        const href = cleanHref(next.href);
        if (href) next.href = href; else delete next.href;
        return { tagName, attribs: next };
      },
    },
  });

  const css = styles.map(scrubCss).filter(Boolean).join('\n');
  return {
    title: (title || fallbackTitle).slice(0, 200),
    html,
    css,
    text: htmlToText(html),
  };
}
