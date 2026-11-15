// Lesson maths and links rendered without raw HTML (M29 task 8).
//
// KaTeX normally hands back an HTML string, which React can only insert with
// dangerouslySetInnerHTML. Instead this walks KaTeX's own render tree (the
// objects its toMarkup() serialises) and builds React elements from it: only
// listed element names are created, attributes are filtered by name and value,
// and style values that could load or run anything are dropped. The output
// matches katex.renderToString (scripts/test-rich-text.mjs checks every lesson
// formula), so the KaTeX stylesheet applies unchanged.
//
// katex is pinned to an exact version in package.json because __renderToDomTree
// and __domTree are its internal (but exported) tree API.
import katex from 'katex';
import { createElement, Fragment, type CSSProperties, type ReactNode } from 'react';

/** The parts of KaTeX's tree nodes read here (see katex/dist/katex.mjs, domTree and mathMLTree). */
interface TexNode {
  children?: TexNode[];
  classes?: string[];
  style?: Record<string, string | undefined>;
  attributes?: Record<string, string>;
  /** SymbolNode and TextNode. */
  text?: string;
  /** SymbolNode: italic correction in em. */
  italic?: number;
  /** MathNode: the MathML element name. */
  type?: string;
  /** SpaceNode. */
  width?: number;
  character?: string | null;
  /** PathNode. */
  alternate?: string;
  toMarkup(): string;
}

interface TexTree {
  __renderToDomTree(tex: string, options: katex.KatexOptions): TexNode;
  __domTree: Record<'Span' | 'Anchor' | 'SymbolNode' | 'SvgNode' | 'PathNode' | 'LineNode', new (...args: never[]) => TexNode>;
}

const tree = katex as unknown as TexTree;
const dom = tree.__domTree;

// Everything KaTeX emits for HTML+MathML output, and nothing that can link or embed.
const MATHML = new Set([
  'math', 'semantics', 'annotation', 'mrow', 'mi', 'mn', 'mo', 'ms', 'mtext', 'mspace', 'msup', 'msub',
  'msubsup', 'mfrac', 'msqrt', 'mroot', 'mstyle', 'mover', 'munder', 'munderover', 'mtable', 'mtr', 'mtd',
  'mlabeledtr', 'mpadded', 'mphantom', 'menclose', 'merror',
]);
const ATTRIBUTE_NAME = /^[a-z][a-z0-9-]*$/i;
const NEVER = /^(on|href$|src$|xlink:|formaction$|srcdoc$|style$|class$)/i;
const UNSAFE_VALUE = /javascript:|vbscript:|data:|url\(|expression\(/i;
// React's names for the hyphenated SVG attributes KaTeX writes.
const REACT_NAME: Record<string, string> = { 'stroke-width': 'strokeWidth', 'aria-hidden': 'aria-hidden' };

/** `n` is an instance of KaTeX's node class `kind` (a plain boolean: every node is a TexNode here). */
function is(n: TexNode, kind: keyof TexTree['__domTree']): boolean {
  return n instanceof dom[kind];
}

function em(n: number): string {
  return `${+n.toFixed(4)}em`;
}

function cleanStyle(style: Record<string, string | undefined> | undefined): CSSProperties | undefined {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(style ?? {})) {
    if (v !== undefined && /^[a-z]+$/i.test(k) && !UNSAFE_VALUE.test(v)) out[k] = String(v);
  }
  return Object.keys(out).length ? (out as CSSProperties) : undefined;
}

/** `a:b;c-d:e` (an SVG `style` attribute) as a React style object. */
function parseStyle(css: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const decl of css.split(';')) {
    const at = decl.indexOf(':');
    if (at > 0) out[decl.slice(0, at).trim().replace(/-([a-z])/g, (_, c: string) => c.toUpperCase())] = decl.slice(at + 1).trim();
  }
  return out;
}

function props(n: TexNode, extra: Record<string, unknown> = {}): Record<string, unknown> {
  const p: Record<string, unknown> = { ...extra };
  for (const [name, value] of Object.entries(n.attributes ?? {})) {
    if (name === 'style') {
      p.style = cleanStyle({ ...parseStyle(value), ...((p.style as Record<string, string>) ?? {}) });
    } else if (ATTRIBUTE_NAME.test(name) && !NEVER.test(name) && !UNSAFE_VALUE.test(value)) {
      p[REACT_NAME[name] ?? name] = value;
    }
  }
  if (n.classes?.length) p.className = n.classes.join(' ');
  const style = cleanStyle(n.style);
  if (style) p.style = { ...((p.style as CSSProperties) ?? {}), ...style };
  return p;
}

function kids(n: TexNode): ReactNode[] {
  return (n.children ?? []).map(toReact);
}

function pathData(n: TexNode): string {
  if (n.alternate) return n.alternate;
  // Named paths live in a table KaTeX does not export; read the one attribute it writes.
  const d = /\bd="([^"]*)"/.exec(n.toMarkup())?.[1] ?? '';
  return /^[\d\s.,a-zA-Z-]*$/.test(d) ? d : '';
}

function toReact(n: TexNode): ReactNode {
  if (is(n, 'Span') || is(n, 'Anchor')) {
    // An Anchor only exists with `trust` on, which this never sets; render it as plain text if it ever does.
    return createElement('span', props(n), ...kids(n));
  }
  if (is(n, 'SymbolNode')) {
    const style = { ...(n.italic && n.italic > 0 ? { marginRight: em(n.italic) } : {}), ...(cleanStyle(n.style) ?? {}) };
    const text = n.text ?? '';
    if (!n.classes?.length && !Object.keys(style).length) return text;
    return createElement('span', { className: n.classes?.length ? n.classes.join(' ') : undefined, style: Object.keys(style).length ? style : undefined }, text);
  }
  if (is(n, 'SvgNode')) return createElement('svg', props(n, { xmlns: 'http://www.w3.org/2000/svg' }), ...kids(n));
  if (is(n, 'PathNode')) return createElement('path', { d: pathData(n) });
  if (is(n, 'LineNode')) return createElement('line', props(n));
  if (typeof n.type === 'string' && Array.isArray(n.children)) {
    return MATHML.has(n.type) ? createElement(n.type, props(n), ...kids(n)) : createElement(Fragment, null, ...kids(n));
  }
  if ('character' in n) {
    return n.character ? createElement('mtext', null, n.character) : createElement('mspace', { width: em(n.width ?? 0) });
  }
  if (typeof n.text === 'string' && !n.children) return n.text;
  if (Array.isArray(n.children)) return createElement(Fragment, null, ...kids(n));
  // Img (\includegraphics) needs `trust`; anything else unknown is dropped.
  return null;
}

/** `tex` as React elements, rendered by KaTeX with the options lessons have always used. */
export function texToReact(tex: string, displayMode: boolean): ReactNode {
  return toReact(tree.__renderToDomTree(tex, { displayMode, throwOnError: false, strict: 'ignore', output: 'htmlAndMathml' }));
}

/** The same options as {@link texToReact}, as KaTeX's own HTML string: for comparing the two. */
export function texToHtml(tex: string, displayMode: boolean): string {
  return katex.renderToString(tex, { displayMode, throwOnError: false, strict: 'ignore', output: 'htmlAndMathml' });
}

/** A lesson link's href if it is a same-site path, a fragment, https: or mailto:; otherwise null. */
export function safeHref(href: string): string | null {
  if (/^\/(?![/\\])/.test(href) || href.startsWith('#')) return href;
  return /^(https:\/\/|mailto:)[^\s]+$/i.test(href) ? href : null;
}
