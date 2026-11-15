// Lesson rich text without raw HTML (M29 task 8): KaTeX rendered through React elements matches
// KaTeX's own HTML for every lesson formula, hostile TeX and links stay inert, and nothing under
// components/learn uses dangerouslySetInnerHTML.
// Run: node scripts/test-rich-text.mjs
import { describe, it, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { transpileForTest } from './transpile-for-test.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const { renderToStaticMarkup } = require(path.join(root, 'node_modules/react-dom/server'));
const { createElement } = require(path.join(root, 'node_modules/react'));

const { load, cleanup } = transpileForTest('rich-text', { dirs: ['lib/learn'] });
after(cleanup);
const { texToReact, texToHtml, safeHref } = load('lib/learn/richText.js');
const { LESSONS } = load('lib/learn/index.js');

const decode = (s) =>
  s.replace(/&(#x[0-9a-f]+|#\d+|quot|amp|lt|gt|apos);/gi, (_, e) =>
    e[0] === '#' ? String.fromCodePoint(e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : +e.slice(1)) : { quot: '"', amp: '&', lt: '<', gt: '>', apos: "'" }[e.toLowerCase()],
  );

/** Markup as a list of tokens that ignores attribute order, style formatting and `<x/>` vs `<x></x>`. */
function normalise(html) {
  const out = [];
  const re = /<(\/?)([a-zA-Z][\w-]*)((?:\s+[^\s=/>]+\s*=\s*"[^"]*")*)\s*(\/?)>|([^<]+)/g;
  for (const m of html.matchAll(re)) {
    if (m[5] !== undefined) {
      out.push(`#${decode(m[5])}`);
      continue;
    }
    const [, close, tag, rawAttrs, selfClose] = m;
    if (close) {
      out.push(`</${tag}`);
      continue;
    }
    const attrs = [...rawAttrs.matchAll(/([^\s=/>]+)\s*=\s*"([^"]*)"/g)].map(([, k, v]) => {
      let value = decode(v);
      if (k === 'style') value = value.split(';').map((d) => d.trim().replace(/\s*:\s*/, ':')).filter(Boolean).sort().join(';');
      if (k === 'class') value = value.split(/\s+/).filter(Boolean).join(' ');
      return `${k}=${value}`;
    });
    out.push(`<${tag} ${attrs.sort().join(' ')}`);
    if (selfClose) out.push(`</${tag}`);
  }
  // Adjacent text runs (React may split or join them) compare as one.
  return out.reduce((acc, t) => (t[0] === '#' && acc.at(-1)?.[0] === '#' ? [...acc.slice(0, -1), acc.at(-1) + t.slice(1)] : [...acc, t]), []);
}

const viaReact = (tex, display) => renderToStaticMarkup(createElement('div', null, texToReact(tex, display))).replace(/^<div>|<\/div>$/g, '');

function lessonFormulas() {
  const strings = (l) => {
    const out = [l.title, l.summary];
    for (const b of l.blocks) {
      if ('text' in b) out.push(b.text);
      if ('items' in b) out.push(...b.items);
      if ('head' in b) out.push(...b.head, ...b.rows.flat());
      if ('caption' in b && b.caption) out.push(b.caption);
    }
    return out;
  };
  const display = [];
  const inline = [];
  for (const l of LESSONS) {
    for (const b of l.blocks) if (b.type === 'formula') display.push(b.tex);
    for (const s of strings(l)) for (const m of s.matchAll(/\\\((.+?)\\\)/g)) inline.push(m[1]);
  }
  return { display, inline };
}

// Constructs lessons do not use yet but KaTeX renders through every node type: SVG paths and lines,
// spaces, colours, arrays, accents, text, and an error.
const EXTRA = [
  String.raw`\sqrt{x^2+1}`, String.raw`\sqrt[3]{x}`, String.raw`\overrightarrow{AB}`, String.raw`\widehat{xyz}`,
  String.raw`\left(\frac{a}{b}\right)`, String.raw`\Bigg[\sum_{i=1}^{n} x_i\Bigg]`, String.raw`\color{red}{y} + \textcolor{#0a0}{z}`,
  String.raw`\begin{pmatrix} 1 & 2 \\ 3 & 4 \end{pmatrix}`, String.raw`a\,b\;c\quad d\!e\hspace{1em}f`,
  String.raw`\text{if } x > 0`, String.raw`\cancel{x}`, String.raw`\boxed{E=mc^2}`, String.raw`\underbrace{a+b}_{n}`,
  String.raw`\hat{\imath} + \vec{v} + \dot{x}`, String.raw`\frac{`, String.raw`x \le y \ne z \approx w`, String.raw`\mathbb{R}^n \to \mathcal{F}`,
];

describe('KaTeX through React elements', () => {
  it('matches katex.renderToString for every lesson formula and the extra constructs', () => {
    const { display, inline } = lessonFormulas();
    assert.ok(display.length > 10 && inline.length > 30, `found ${display.length} display and ${inline.length} inline formulas`);
    const cases = [...display.map((t) => [t, true]), ...inline.map((t) => [t, false]), ...EXTRA.flatMap((t) => [[t, true], [t, false]])];
    for (const [tex, display] of cases) {
      assert.deepEqual(normalise(viaReact(tex, display)), normalise(texToHtml(tex, display)), `${display ? 'display' : 'inline'}: ${tex}`);
    }
  });

  it('keeps hostile TeX inert', () => {
    const hostile = [
      String.raw`\href{javascript:alert(1)}{click}`, String.raw`\url{javascript:alert(1)}`,
      String.raw`\includegraphics{https://example.com/x.png}`, String.raw`\htmlClass{x}{y}`, String.raw`\htmlStyle{background:url(x)}{y}`,
      String.raw`\htmlId{x}{y}`, String.raw`\htmlData{onclick=alert(1)}{y}`, String.raw`\color{red;background:url(x)}{y}`,
      String.raw`\text{<img src=x onerror=alert(1)>}`, String.raw`</span><script>alert(1)</script>`,
    ];
    for (const tex of hostile) {
      const html = viaReact(tex, false);
      // The source may be shown as (escaped) text, since KaTeX prints what it refused; only real tags count.
      const tags = [...html.matchAll(/<[^>]*>/g)].map(([t]) => t);
      for (const tag of tags) {
        assert.doesNotMatch(tag, /^<\/?(a|img|script|iframe|object|embed)\b/i, `${tex}: ${tag}`);
        assert.doesNotMatch(tag, /\s(on\w+|href|src|xlink:href)\s*=/i, `${tex}: ${tag}`);
        for (const [, v] of tag.matchAll(/="([^"]*)"/g)) assert.doesNotMatch(decode(v), /javascript:|url\(/i, `${tex}: ${tag}`);
      }
    }
  });
});

describe('lesson links', () => {
  it('allows same-site paths, fragments, https: and mailto:', () => {
    for (const ok of ['/learn/risk/var', '/studio?tab=data', '#notes', 'https://example.com/a', 'mailto:team@example.com']) assert.equal(safeHref(ok), ok);
  });
  it('refuses everything else', () => {
    for (const bad of ['javascript:alert(1)', 'JavaScript:alert(1)', 'data:text/html,x', 'vbscript:x', '//evil.example', '/\\evil.example', 'http://example.com', 'ftp://x', 'learn/x', ' https://x']) {
      assert.equal(safeHref(bad), null, bad);
    }
  });
});

describe('no raw HTML in lesson components', () => {
  it('components/learn never uses dangerouslySetInnerHTML', () => {
    const dir = path.join(root, 'components/learn');
    for (const f of fs.readdirSync(dir).filter((f) => /\.tsx?$/.test(f))) {
      assert.doesNotMatch(fs.readFileSync(path.join(dir, f), 'utf8'), /dangerouslySetInnerHTML/, f);
    }
  });
});
