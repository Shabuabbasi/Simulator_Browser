import { Parser } from 'htmlparser2';
import { sanitizePage, scrubCss } from '../src/common/sanitize';

const ALLOWED_TAGS = new Set([
  'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'p', 'br', 'hr', 'div', 'span', 'a', 'ul', 'ol', 'li', 'dl', 'dt', 'dd',
  'blockquote', 'pre', 'code', 'em', 'strong', 'b', 'i', 'u', 's', 'small', 'sub', 'sup', 'mark', 'abbr', 'cite',
  'q', 'kbd', 'samp', 'var', 'del', 'ins', 'time', 'table', 'thead', 'tbody', 'tfoot', 'tr', 'th', 'td', 'caption',
  'colgroup', 'col', 'figure', 'figcaption', 'section', 'article', 'aside', 'header', 'footer', 'nav', 'main',
  'address', 'details', 'summary',
]);
const ALLOWED_ATTRS = new Set([
  'class', 'id', 'style', 'title', 'lang', 'dir', 'href', 'colspan', 'rowspan', 'scope', 'start', 'type',
  'datetime', 'open',
]);

/** Re-parse the output and assert only allow-listed, inert things came out. */
function assertInert(html: string) {
  const parser = new Parser({
    onopentag(name, attribs) {
      expect(ALLOWED_TAGS.has(name)).toBe(true);
      for (const [key, value] of Object.entries(attribs)) {
        expect(ALLOWED_ATTRS.has(key)).toBe(true);
        expect(key.startsWith('on')).toBe(false);
        if (key === 'href') {
          expect(/^(#[\w\-:.]*|zz:\/\/[a-z0-9.-]+|https?:\/\/\S+)$/i.test(value)).toBe(true);
        }
        if (key === 'style') {
          expect(/url\s*\(|expression|@import|javascript|</i.test(value)).toBe(false);
        }
      }
    },
  });
  parser.write(html);
  parser.end();
  expect(html.toLowerCase()).not.toContain('<script');
  expect(html.toLowerCase()).not.toContain('javascript:');
}

const CORPUS: Array<[string, string]> = [
  ['script tag', '<p>hi</p><script>alert(1)</script>'],
  ['script upper-case / split', '<SCRIPT SRC=//evil/x.js></SCRIPT><ScRiPt>alert(1)</ScRiPt>'],
  ['img onerror', '<img src=x onerror=alert(1)>'],
  ['svg onload', '<svg onload=alert(1)><script>alert(2)</script></svg>'],
  ['svg with nested style/a', '<svg><a href="javascript:alert(1)"><text>x</text></a><style>*{x:y}</style></svg>'],
  ['math xss', '<math><mtext><table><mglyph><style><img src=x onerror=alert(1)>'],
  ['javascript href', '<a href="javascript:alert(1)">x</a>'],
  ['javascript href case/tab', '<a href="JaVa\tScRiPt:alert(1)">x</a>'],
  ['javascript href newline', '<a href="java\nscript:alert(1)">x</a>'],
  ['javascript href entity', '<a href="&#106;avascript:alert(1)">x</a>'],
  ['javascript href entity colon', '<a href="javascript&colon;alert(1)">x</a>'],
  ['data href', '<a href="data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg==">x</a>'],
  ['vbscript href', '<a href="vbscript:msgbox(1)">x</a>'],
  ['protocol relative', '<a href="//evil.com/x">x</a>'],
  ['iframe', '<iframe src="https://evil.com"></iframe><iframe srcdoc="<script>alert(1)</script>"></iframe>'],
  ['object / embed', '<object data="x.swf"></object><embed src="x.swf">'],
  ['form', '<form action="https://evil.com"><input name=x><button>go</button></form>'],
  ['base tag', '<base href="https://evil.com/"><a href="x.zz">x</a>'],
  ['meta refresh', '<meta http-equiv="refresh" content="0;url=https://evil.com">'],
  ['link stylesheet', '<link rel="stylesheet" href="https://evil.com/x.css">'],
  ['style attribute url', '<div style="background:url(https://evil.com/x)">x</div>'],
  ['style attribute expression', '<div style="width:expression(alert(1))">x</div>'],
  ['event handlers', '<p onclick="alert(1)" onmouseover="alert(2)" onfocus=alert(3) autofocus>x</p>'],
  ['body onload', '<body onload=alert(1)><p>x</p></body>'],
  ['unclosed tags', '<div><p><a href="javascript:alert(1)">x<script>alert(1)'],
  ['malformed nesting', '<<script>alert(1)//<</script>'],
  ['comment break-out', '<!--><script>alert(1)</script>-->'],
  ['noscript mutation', '<noscript><p title="</noscript><img src=x onerror=alert(1)>"></noscript>'],
  ['textarea / xmp', '<textarea></textarea><img src=x onerror=alert(1)>'],
  ['xmp mutation', '<xmp><img src=x onerror=alert(1)></xmp>'],
  ['template', '<template><script>alert(1)</script></template>'],
  ['details ontoggle', '<details open ontoggle=alert(1)>x</details>'],
  ['style tag breakout', '<style>body{}</style><script>alert(1)</script>'],
  ['style close tag in css', '<style>p{color:red}</style><img src=x onerror=alert(1)><style>'],
  ['audio/video', '<video src=x onerror=alert(1)><source src=x></video><audio src=x onerror=alert(1)>'],
  ['attr injection via id', '<p id="x&quot; onclick=&quot;alert(1)">x</p>'],
  ['class injection', '<p class=\'a" onmouseover="alert(1)\'>x</p>'],
  ['nul bytes', '<scr\u0000ipt>alert(1)</scr\u0000ipt>'],
];

describe('sanitizePage', () => {
  it.each(CORPUS)('contains: %s', (_name, payload) => {
    const result = sanitizePage(payload);
    assertInert(result.html);
    expect(result.css).not.toMatch(/url\s*\(|@import|<|\\/i);
  });

  it('removes the dangerous parts but keeps surrounding prose', () => {
    const { html } = sanitizePage('<h1>Hello</h1><p>Keep <b>this</b></p><script>alert(1)</script>');
    expect(html).toContain('<h1>Hello</h1>');
    expect(html).toContain('<b>this</b>');
    expect(html).not.toContain('alert');
  });

  it('drops html/head/body wrappers and title text from the body', () => {
    const { html, title } = sanitizePage(
      '<html><head><title>My Page</title><meta charset=utf-8></head><body><p>Body</p></body></html>',
    );
    expect(title).toBe('My Page');
    expect(html).toBe('<p>Body</p>');
  });

  it('falls back from <title> to the first <h1> to the supplied fallback', () => {
    expect(sanitizePage('<h1>Heading</h1>').title).toBe('Heading');
    expect(sanitizePage('<p>none</p>', 'fallback.zz').title).toBe('fallback.zz');
  });

  describe('links', () => {
    it('canonicalises address links, keeps broken-but-valid ones and fragments', () => {
      const { html } = sanitizePage(
        '<a href="Tidepool.ZZ">a</a><a href="zz://never-existed.zz/">b</a><a href="#top">c</a>',
      );
      expect(html).toContain('href="zz://tidepool.zz"');
      expect(html).toContain('href="zz://never-existed.zz"');
      expect(html).toContain('href="#top"');
    });

    it('keeps real-looking web links as inert hrefs and drops everything else', () => {
      const { html } = sanitizePage(
        '<a href="https://example.com/x">w</a><a href="mailto:a@b.c">m</a><a href="relative/path">r</a>',
      );
      expect(html).toContain('href="https://example.com/x"');
      expect(html).not.toContain('mailto');
      expect(html).not.toContain('relative/path');
      expect(html).toContain('>m</a>');
    });
  });

  describe('css', () => {
    it('lifts <style> out of the body and scrubs it', () => {
      const result = sanitizePage(
        '<style>@import url(https://evil.com/a.css); p { color: red; background: url(x) } </style><p>x</p>',
      );
      expect(result.html).toBe('<p>x</p>');
      expect(result.css).toContain('color: red');
      expect(result.css).not.toMatch(/@import|url\s*\(/i);
    });

    it('cannot hide url() behind comments or escapes, or close the style tag', () => {
      expect(scrubCss('a{b:u/**/rl(x)}')).not.toMatch(/url\s*\(/i);
      expect(scrubCss('a{b:\\75rl(x)}')).not.toMatch(/url\s*\(/i);
      expect(scrubCss('a{}</style><script>alert(1)</script>')).not.toContain('<');
    });

    it('keeps ordinary selectors including the child combinator', () => {
      expect(scrubCss('ul > li { margin: 0 }')).toBe('ul > li { margin: 0 }');
    });
  });

  it('extracts plain text for search without markup or css', () => {
    const { text } = sanitizePage('<style>p{color:red}</style><h1>Tide</h1><p>Low <em>tide</em> pools</p>');
    expect(text).toBe('Tide Low tide pools');
  });
});
