import { isSafeImageObjectOrDataUrl } from '../../shared/htmlSanitizer';

const ALLOWED_CONVERTER_TAGS = new Set([
  'P',
  'DIV',
  'BR',
  'HR',
  'SPAN',
  'STRONG',
  'B',
  'EM',
  'I',
  'U',
  'S',
  'STRIKE',
  'SUB',
  'SUP',
  'H1',
  'H2',
  'H3',
  'H4',
  'H5',
  'H6',
  'BLOCKQUOTE',
  'PRE',
  'CODE',
  'UL',
  'OL',
  'LI',
  'TABLE',
  'THEAD',
  'TBODY',
  'TFOOT',
  'COLGROUP',
  'COL',
  'TR',
  'TD',
  'TH',
  'FONT',
  'IMG',
  'FIGURE',
  'FIGCAPTION',
]);

const STRIP_COMPLETELY_TAGS = new Set([
  'SCRIPT',
  'STYLE',
  'IFRAME',
  'OBJECT',
  'EMBED',
  'SVG',
  'MATH',
  'LINK',
  'META',
  'FORM',
  'INPUT',
  'BUTTON',
  'TEXTAREA',
  'SELECT',
  'OPTION',
  'NOSCRIPT',
  'TEMPLATE',
  'BASE',
  'APPLET',
  'AUDIO',
  'VIDEO',
  'SOURCE',
  'TRACK',
]);

const ALLOWED_CSS_PROPS = new Set([
  'text-align',
  'font-family',
  'font-size',
  'font-weight',
  'font-style',
  'text-decoration',
  'text-transform',
  'line-height',
  'color',
  'background-color',
  'background',
  'margin',
  'margin-left',
  'margin-right',
  'margin-top',
  'margin-bottom',
  'padding',
  'padding-left',
  'padding-right',
  'padding-top',
  'padding-bottom',
  'width',
  'min-width',
  'max-width',
  'height',
  'min-height',
  'max-height',
  'table-layout',
  'border',
  'border-collapse',
  'border-spacing',
  'border-top',
  'border-right',
  'border-bottom',
  'border-left',
  'border-color',
  'border-width',
  'border-style',
  'border-radius',
  'vertical-align',
  'word-wrap',
  'overflow-wrap',
  'word-break',
  'text-indent',
  'white-space',
  'display',
  'float',
  'clear',
  'letter-spacing',
  'list-style-type',
  'object-fit',
  'box-sizing',
]);

const DANGEROUS_CSS_VALUE_RE =
  /(?:expression|url\s*\(|javascript:|vbscript:|data:|@import|-moz-binding|\\|fixed)/i;

function sanitizeCssValue(prop: string, val: string): string | null {
  if (!prop || !val) return null;
  if (!ALLOWED_CSS_PROPS.has(prop)) return null;
  if (DANGEROUS_CSS_VALUE_RE.test(val)) return null;
  if (/[<>]/.test(val)) return null;
  if (prop === 'background' && !/^(?:#[0-9a-f]{3,8}|rgba?\([^)]+\)|transparent|[a-z]{3,20})$/i.test(val)) {
    return null;
  }
  return `${prop}:${val}`;
}

function sanitizeStyleAttribute(rawStyle: string): string {
  const safeParts: string[] = [];
  for (const decl of rawStyle.split(';')) {
    const colonIdx = decl.indexOf(':');
    if (colonIdx <= 0) continue;
    const prop = decl.slice(0, colonIdx).trim().toLowerCase();
    const val = decl.slice(colonIdx + 1).trim();
    const cleanDecl = sanitizeCssValue(prop, val);
    if (cleanDecl) safeParts.push(cleanDecl);
  }
  return safeParts.join(';');
}

function sanitizeDomNode(node: Node, doc: Document): void {
  const children = Array.from(node.childNodes);
  for (const child of children) {
    if (child.nodeType === Node.COMMENT_NODE) {
      node.removeChild(child);
      continue;
    }
    if (child.nodeType !== Node.ELEMENT_NODE) {
      continue;
    }

    const el = child as Element;
    const tag = el.tagName.toUpperCase();

    if (STRIP_COMPLETELY_TAGS.has(tag)) {
      node.removeChild(el);
      continue;
    }

    sanitizeDomNode(el, doc);

    if (!ALLOWED_CONVERTER_TAGS.has(tag)) {
      const frag = doc.createDocumentFragment();
      while (el.firstChild) {
        frag.appendChild(el.firstChild);
      }
      node.replaceChild(frag, el);
      continue;
    }

    if (tag === 'IMG') {
      const src = el.getAttribute('src') || '';
      if (!isSafeImageObjectOrDataUrl(src)) {
        node.removeChild(el);
        continue;
      }
    }

    for (const attr of Array.from(el.attributes)) {
      const name = attr.name.toLowerCase();
      const val = attr.value;

      if (name.startsWith('on')) {
        el.removeAttribute(attr.name);
        continue;
      }

      if (name === 'style') {
        const cleanStyle = sanitizeStyleAttribute(val);
        if (cleanStyle) {
          el.setAttribute('style', cleanStyle);
        } else {
          el.removeAttribute('style');
        }
        continue;
      }

      if (tag === 'IMG') {
        if (name === 'src') {
          continue;
        }
        if (name === 'alt') {
          el.setAttribute('alt', val.slice(0, 200));
          continue;
        }
        if (name === 'data-conv-img-id') {
          if (/^[a-zA-Z0-9_-]{1,64}$/.test(val)) {
            continue;
          }
          el.removeAttribute(attr.name);
          continue;
        }
        if (name === 'width' || name === 'height') {
          const num = parseInt(val, 10);
          if (Number.isFinite(num) && num >= 8 && num <= 2400) {
            el.setAttribute(name, String(num));
          } else {
            el.removeAttribute(attr.name);
          }
          continue;
        }
      }

      if ((tag === 'TD' || tag === 'TH') && (name === 'colspan' || name === 'rowspan')) {
        const num = parseInt(val, 10);
        if (!Number.isFinite(num) || num < 1 || num > 60) {
          el.removeAttribute(attr.name);
        } else {
          el.setAttribute(name, String(num));
        }
        continue;
      }

      if (name === 'align') {
        if (!/^(left|center|right|justify)$/i.test(val.trim())) {
          el.removeAttribute(attr.name);
        }
        continue;
      }

      if (tag === 'FONT' && (name === 'face' || name === 'size' || name === 'color')) {
        if (/[<>;"()]/.test(val) || val.length > 80) {
          el.removeAttribute(attr.name);
        }
        continue;
      }

      el.removeAttribute(attr.name);
    }
  }
}

export function sanitizeConverterHtml(rawHtml: string): string {
  if (!rawHtml || typeof rawHtml !== 'string') return '<p><br></p>';

  if (typeof DOMParser !== 'undefined') {
    const doc = new DOMParser().parseFromString(rawHtml, 'text/html');
    sanitizeDomNode(doc.body, doc);
    const cleaned = doc.body.innerHTML.trim();
    return cleaned || '<p><br></p>';
  }

  return rawHtml
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(
      /<(?:iframe|object|embed|svg|math|form|link|meta)[^>]*>[\s\S]*?<\/(?:iframe|object|embed|svg|math|form)>/gi,
      ''
    )
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/javascript\s*:/gi, '');
}

export function escapeConverterHtmlText(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
