import jsyaml from 'js-yaml';
import { format as formatSql } from 'sql-formatter';

export type TextToolOption =
  | { key: string; type: 'select'; label: string; default: string; values: [string, string][] }
  | { key: string; type: 'check'; label: string; default: boolean }
  | { key: string; type: 'text'; label: string; default: string };

export interface TextTool {
  id: string;
  name: string;
  group: 'Transform' | 'Encode' | 'Lines' | 'Convert';
  options?: TextToolOption[];
  sync?: boolean;
  run: (input: string, opts: Record<string, string | boolean>) => string | Promise<string>;
}

function splitLines(s: string): string[] {
  return s.split(/\r?\n/);
}
function joinLines(arr: string[]): string {
  return arr.join('\n');
}
function cap(w: string): string {
  return w ? w[0].toUpperCase() + w.slice(1) : w;
}
function camel(s: string): string {
  return s.replace(/-([a-z])/g, (_, c: string) => c.toUpperCase());
}

const CASE_MODES: [string, string][] = [
  ['upper', 'UPPERCASE'],
  ['lower', 'lowercase'],
  ['title', 'Title Case'],
  ['camel', 'camelCase'],
  ['pascal', 'PascalCase'],
  ['snake', 'snake_case'],
  ['kebab', 'kebab-case'],
  ['const', 'CONSTANT_CASE'],
];

function toCase(s: string, mode: string): string {
  if (mode === 'upper') return s.toUpperCase();
  if (mode === 'lower') return s.toLowerCase();
  if (mode === 'title') return s.replace(/\w\S*/g, (w) => w[0].toUpperCase() + w.slice(1).toLowerCase());
  const words = s
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean)
    .map((w) => w.toLowerCase());
  if (!words.length) return '';
  if (mode === 'camel') return words[0] + words.slice(1).map(cap).join('');
  if (mode === 'pascal') return words.map(cap).join('');
  if (mode === 'snake') return words.join('_');
  if (mode === 'kebab') return words.join('-');
  if (mode === 'const') return words.join('_').toUpperCase();
  return s;
}

function b64EncodeUtf8(s: string): string {
  return btoa(String.fromCharCode(...new TextEncoder().encode(s)));
}
function b64DecodeUtf8(s: string): string {
  const bin = atob(s.trim());
  const arr = Uint8Array.from(bin, (c) => c.charCodeAt(0));
  return new TextDecoder().decode(arr);
}

function sortKeys(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(sortKeys);
  if (v && typeof v === 'object') {
    const obj = v as Record<string, unknown>;
    return Object.keys(obj)
      .sort()
      .reduce<Record<string, unknown>>((a, k) => {
        a[k] = sortKeys(obj[k]);
        return a;
      }, {});
  }
  return v;
}

async function hashStr(s: string, algo: string): Promise<string> {
  if (algo === 'MD5') return md5(s);
  const buf = new TextEncoder().encode(s);
  const sig = await crypto.subtle.digest(algo, buf);
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function md5(str: string): string {
  const rhex = (n: number) => {
    let s = '';
    for (let j = 0; j <= 3; j++) {
      s += ((n >> (j * 8 + 4)) & 0x0f).toString(16) + ((n >> (j * 8)) & 0x0f).toString(16);
    }
    return s;
  };
  const add = (x: number, y: number) => {
    const l = (x & 0xffff) + (y & 0xffff);
    return (((x >> 16) + (y >> 16) + (l >> 16)) << 16) | (l & 0xffff);
  };
  const rol = (n: number, c: number) => (n << c) | (n >>> (32 - c));
  const cmn = (q: number, a: number, b: number, x: number, s: number, t: number) =>
    add(rol(add(add(a, q), add(x, t)), s), b);
  const ff = (a: number, b: number, c: number, d: number, x: number, s: number, t: number) =>
    cmn((b & c) | (~b & d), a, b, x, s, t);
  const gg = (a: number, b: number, c: number, d: number, x: number, s: number, t: number) =>
    cmn((b & d) | (c & ~d), a, b, x, s, t);
  const hh = (a: number, b: number, c: number, d: number, x: number, s: number, t: number) =>
    cmn(b ^ c ^ d, a, b, x, s, t);
  const ii = (a: number, b: number, c: number, d: number, x: number, s: number, t: number) =>
    cmn(c ^ (b | ~d), a, b, x, s, t);

  const bytes = new TextEncoder().encode(str);
  const nbits = bytes.length * 8;
  const nwords = (((nbits + 64) >>> 9) << 4) + 16;
  const x = new Array<number>(nwords).fill(0);
  for (let i = 0; i < bytes.length; i++) x[i >> 2] |= bytes[i] << ((i % 4) * 8);
  x[nbits >> 5] |= 0x80 << (nbits % 32);
  x[nwords - 2] = nbits;
  let a = 1732584193;
  let b = -271733879;
  let c = -1732584194;
  let d = 271733878;
  for (let i = 0; i < x.length; i += 16) {
    const [oa, ob, oc, od] = [a, b, c, d];
    a = ff(a, b, c, d, x[i + 0], 7, -680876936); d = ff(d, a, b, c, x[i + 1], 12, -389564586); c = ff(c, d, a, b, x[i + 2], 17, 606105819); b = ff(b, c, d, a, x[i + 3], 22, -1044525330);
    a = ff(a, b, c, d, x[i + 4], 7, -176418897); d = ff(d, a, b, c, x[i + 5], 12, 1200080426); c = ff(c, d, a, b, x[i + 6], 17, -1473231341); b = ff(b, c, d, a, x[i + 7], 22, -45705983);
    a = ff(a, b, c, d, x[i + 8], 7, 1770035416); d = ff(d, a, b, c, x[i + 9], 12, -1958414417); c = ff(c, d, a, b, x[i + 10], 17, -42063); b = ff(b, c, d, a, x[i + 11], 22, -1990404162);
    a = ff(a, b, c, d, x[i + 12], 7, 1804603682); d = ff(d, a, b, c, x[i + 13], 12, -40341101); c = ff(c, d, a, b, x[i + 14], 17, -1502002290); b = ff(b, c, d, a, x[i + 15], 22, 1236535329);
    a = gg(a, b, c, d, x[i + 1], 5, -165796510); d = gg(d, a, b, c, x[i + 6], 9, -1069501632); c = gg(c, d, a, b, x[i + 11], 14, 643717713); b = gg(b, c, d, a, x[i + 0], 20, -373897302);
    a = gg(a, b, c, d, x[i + 5], 5, -701558691); d = gg(d, a, b, c, x[i + 10], 9, 38016083); c = gg(c, d, a, b, x[i + 15], 14, -660478335); b = gg(b, c, d, a, x[i + 4], 20, -405537848);
    a = gg(a, b, c, d, x[i + 9], 5, 568446438); d = gg(d, a, b, c, x[i + 14], 9, -1019803690); c = gg(c, d, a, b, x[i + 3], 14, -187363961); b = gg(b, c, d, a, x[i + 8], 20, 1163531501);
    a = gg(a, b, c, d, x[i + 13], 5, -1444681467); d = gg(d, a, b, c, x[i + 2], 9, -51403784); c = gg(c, d, a, b, x[i + 7], 14, 1735328473); b = gg(b, c, d, a, x[i + 12], 20, -1926607734);
    a = hh(a, b, c, d, x[i + 5], 4, -378558); d = hh(d, a, b, c, x[i + 8], 11, -2022574463); c = hh(c, d, a, b, x[i + 11], 16, 1839030562); b = hh(b, c, d, a, x[i + 14], 23, -35309556);
    a = hh(a, b, c, d, x[i + 1], 4, -1530992060); d = hh(d, a, b, c, x[i + 4], 11, 1272893353); c = hh(c, d, a, b, x[i + 7], 16, -155497632); b = hh(b, c, d, a, x[i + 10], 23, -1094730640);
    a = hh(a, b, c, d, x[i + 13], 4, 681279174); d = hh(d, a, b, c, x[i + 0], 11, -358537222); c = hh(c, d, a, b, x[i + 3], 16, -722521979); b = hh(b, c, d, a, x[i + 6], 23, 76029189);
    a = hh(a, b, c, d, x[i + 9], 4, -640364487); d = hh(d, a, b, c, x[i + 12], 11, -421815835); c = hh(c, d, a, b, x[i + 15], 16, 530742520); b = hh(b, c, d, a, x[i + 2], 23, -995338651);
    a = ii(a, b, c, d, x[i + 0], 6, -198630844); d = ii(d, a, b, c, x[i + 7], 10, 1126891415); c = ii(c, d, a, b, x[i + 14], 15, -1416354905); b = ii(b, c, d, a, x[i + 5], 21, -57434055);
    a = ii(a, b, c, d, x[i + 12], 6, 1700485571); d = ii(d, a, b, c, x[i + 3], 10, -1894986606); c = ii(c, d, a, b, x[i + 10], 15, -1051523); b = ii(b, c, d, a, x[i + 1], 21, -2054922799);
    a = ii(a, b, c, d, x[i + 8], 6, 1873313359); d = ii(d, a, b, c, x[i + 15], 10, -30611744); c = ii(c, d, a, b, x[i + 6], 15, -1560198380); b = ii(b, c, d, a, x[i + 13], 21, 1309151649);
    a = ii(a, b, c, d, x[i + 4], 6, -145523070); d = ii(d, a, b, c, x[i + 11], 10, -1120210379); c = ii(c, d, a, b, x[i + 2], 15, 718787259); b = ii(b, c, d, a, x[i + 9], 21, -343485551);
    a = add(a, oa); b = add(b, ob); c = add(c, oc); d = add(d, od);
  }
  return rhex(a) + rhex(b) + rhex(c) + rhex(d);
}

function tomlParse(s: string): Record<string, unknown> {
  const root: Record<string, unknown> = {};
  let ctx = root;
  for (const rawLine of s.split(/\r?\n/)) {
    const line = rawLine.replace(/#.*$/, '').trim();
    if (!line) continue;
    const m = line.match(/^\[([^\]]+)\]$/);
    if (m) {
      ctx = root;
      for (const k of m[1].split('.')) {
        ctx = (ctx[k] ||= {}) as Record<string, unknown>;
      }
      continue;
    }
    const eq = line.indexOf('=');
    if (eq < 0) continue;
    ctx[line.slice(0, eq).trim()] = tomlValue(line.slice(eq + 1).trim());
  }
  return root;
}
function tomlValue(v: string): unknown {
  if (v === 'true') return true;
  if (v === 'false') return false;
  if (/^-?\d+$/.test(v)) return parseInt(v, 10);
  if (/^-?\d+\.\d+$/.test(v)) return parseFloat(v);
  if (/^".*"$/.test(v)) return JSON.parse(v);
  if (/^'.*'$/.test(v)) return v.slice(1, -1);
  if (/^\[.*\]$/.test(v)) {
    try { return JSON.parse(v); } catch { return v; }
  }
  return v;
}
function tomlStringify(obj: Record<string, unknown>, prefix = ''): string {
  const scalars: [string, unknown][] = [];
  const sections: [string, Record<string, unknown>][] = [];
  for (const k of Object.keys(obj)) {
    const v = obj[k];
    if (v && typeof v === 'object' && !Array.isArray(v)) sections.push([k, v as Record<string, unknown>]);
    else scalars.push([k, v]);
  }
  let out = '';
  if (prefix && scalars.length) out += `[${prefix}]\n`;
  for (const [k, v] of scalars) out += `${k} = ${JSON.stringify(v)}\n`;
  for (const [k, v] of sections) {
    out += (out ? '\n' : '') + tomlStringify(v, prefix ? `${prefix}.${k}` : k);
  }
  return out;
}

function goName(k: string): string {
  if (!k) return 'Field';
  const parts = k.split(/[^A-Za-z0-9]+/).filter(Boolean);
  const p = parts.map((w) => w[0].toUpperCase() + w.slice(1)).join('') || 'Field';
  return /^[A-Za-z]/.test(p) ? p : 'F' + p;
}
function goType(v: unknown): string {
  if (v === null || v === undefined) return 'any';
  if (Array.isArray(v)) return '[]' + (v.length ? goType(v[0]) : 'any');
  if (typeof v === 'object') return 'map[string]any';
  if (typeof v === 'string') return 'string';
  if (typeof v === 'boolean') return 'bool';
  if (typeof v === 'number') return Number.isInteger(v) ? 'int' : 'float64';
  return 'any';
}
function jsonToGo(v: unknown, rootName: string): string {
  const structs: string[] = [];
  function emit(obj: Record<string, unknown>, name: string) {
    const fields: string[] = [];
    for (const k of Object.keys(obj)) {
      const vv = obj[k];
      let typ: string;
      if (vv && typeof vv === 'object' && !Array.isArray(vv)) {
        typ = goName(k);
        emit(vv as Record<string, unknown>, typ);
      } else if (Array.isArray(vv) && vv[0] && typeof vv[0] === 'object' && !Array.isArray(vv[0])) {
        const inner = goName(k).replace(/s$/, '') || goName(k) + 'Item';
        typ = '[]' + inner;
        emit(vv[0] as Record<string, unknown>, inner);
      } else {
        typ = goType(vv);
      }
      fields.push(`\t${goName(k)} ${typ} \`json:"${k}"\``);
    }
    structs.push(`type ${name} struct {\n${fields.join('\n')}\n}`);
  }
  if (Array.isArray(v)) {
    if (v[0] && typeof v[0] === 'object') {
      emit(v[0] as Record<string, unknown>, rootName);
      return structs.reverse().join('\n\n');
    }
    return `type ${rootName} ${goType(v)}`;
  }
  if (v && typeof v === 'object') {
    emit(v as Record<string, unknown>, rootName);
    return structs.reverse().join('\n\n');
  }
  return `type ${rootName} ${goType(v)}`;
}

function tsType(v: unknown): string {
  if (v === null) return 'null';
  if (Array.isArray(v)) return (v.length ? tsType(v[0]) : 'unknown') + '[]';
  if (typeof v === 'object') return 'Record<string, unknown>';
  return typeof v === 'number' ? 'number' : typeof v;
}
function jsonToTS(v: unknown, rootName: string): string {
  const out: string[] = [];
  function emit(obj: Record<string, unknown>, name: string) {
    const fields: string[] = [];
    for (const k of Object.keys(obj)) {
      const vv = obj[k];
      let typ: string;
      if (vv && typeof vv === 'object' && !Array.isArray(vv)) {
        typ = goName(k);
        emit(vv as Record<string, unknown>, typ);
      } else if (Array.isArray(vv) && vv[0] && typeof vv[0] === 'object' && !Array.isArray(vv[0])) {
        const inner = goName(k).replace(/s$/, '') || goName(k) + 'Item';
        typ = inner + '[]';
        emit(vv[0] as Record<string, unknown>, inner);
      } else {
        typ = tsType(vv);
      }
      const safe = /^[A-Za-z_][A-Za-z0-9_]*$/.test(k) ? k : JSON.stringify(k);
      fields.push(`  ${safe}: ${typ};`);
    }
    out.push(`interface ${name} {\n${fields.join('\n')}\n}`);
  }
  if (v && typeof v === 'object' && !Array.isArray(v)) emit(v as Record<string, unknown>, rootName);
  else return `type ${rootName} = ${tsType(v)};`;
  return out.reverse().join('\n\n');
}

function csvParse(text: string): string[][] {
  const rows: string[][] = [];
  let i = 0;
  let field = '';
  let row: string[] = [];
  let inQ = false;
  while (i < text.length) {
    const c = text[i];
    if (inQ) {
      if (c === '"') {
        if (text[i + 1] === '"') { field += '"'; i += 2; continue; }
        inQ = false; i++; continue;
      }
      field += c; i++; continue;
    }
    if (c === '"') { inQ = true; i++; continue; }
    if (c === ',') { row.push(field); field = ''; i++; continue; }
    if (c === '\n' || c === '\r') {
      row.push(field); rows.push(row); row = []; field = '';
      if (c === '\r' && text[i + 1] === '\n') i++;
      i++; continue;
    }
    field += c; i++;
  }
  if (field !== '' || row.length) { row.push(field); rows.push(row); }
  return rows.filter((r) => r.length > 1 || (r.length === 1 && r[0] !== ''));
}
function csvStringify(rows: unknown[][]): string {
  return rows
    .map((r) =>
      r
        .map((cell) => {
          const s = String(cell ?? '');
          return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
        })
        .join(','),
    )
    .join('\n');
}

function xmlParse(text: string): Record<string, unknown> {
  const doc = new DOMParser().parseFromString(text, 'application/xml');
  if (doc.querySelector('parsererror')) throw new Error('Invalid XML');
  function walk(node: Element): unknown {
    const obj: Record<string, unknown> = {};
    for (const attr of Array.from(node.attributes)) obj['@' + attr.name] = attr.value;
    const elems = Array.from(node.children);
    if (!elems.length) {
      const txt = (node.textContent || '').trim();
      if (!Object.keys(obj).length) return txt;
      if (txt) obj['#text'] = txt;
      return obj;
    }
    for (const el of elems) {
      const v = walk(el);
      if (obj[el.tagName] !== undefined) {
        if (!Array.isArray(obj[el.tagName])) obj[el.tagName] = [obj[el.tagName]];
        (obj[el.tagName] as unknown[]).push(v);
      } else {
        obj[el.tagName] = v;
      }
    }
    return obj;
  }
  return { [doc.documentElement.tagName]: walk(doc.documentElement) };
}

function jsonToXml(obj: Record<string, unknown>, indent = 0): string {
  const lines: string[] = [];
  const escXml = (s: unknown) =>
    String(s).replace(/[<>&"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c] || c));
  function emit(tag: string, val: unknown, ind: number) {
    const p = '  '.repeat(ind);
    if (val === null || val === undefined) { lines.push(`${p}<${tag}/>`); return; }
    if (Array.isArray(val)) { val.forEach((v) => emit(tag, v, ind)); return; }
    if (typeof val === 'object') {
      const rec = val as Record<string, unknown>;
      const attrs: string[] = [];
      const children: { text?: unknown; tag?: string; val?: unknown }[] = [];
      for (const k of Object.keys(rec)) {
        if (k.startsWith('@')) attrs.push(`${k.slice(1)}="${escXml(rec[k])}"`);
        else if (k === '#text') children.push({ text: rec[k] });
        else children.push({ tag: k, val: rec[k] });
      }
      const at = attrs.length ? ' ' + attrs.join(' ') : '';
      if (!children.length) { lines.push(`${p}<${tag}${at}/>`); return; }
      if (children.length === 1 && children[0].text !== undefined) {
        lines.push(`${p}<${tag}${at}>${escXml(children[0].text)}</${tag}>`);
        return;
      }
      lines.push(`${p}<${tag}${at}>`);
      for (const c of children) {
        if (c.text !== undefined) lines.push('  '.repeat(ind + 1) + escXml(c.text));
        else if (c.tag) emit(c.tag, c.val, ind + 1);
      }
      lines.push(`${p}</${tag}>`);
      return;
    }
    lines.push(`${p}<${tag}>${escXml(val)}</${tag}>`);
  }
  const root = Object.keys(obj)[0];
  emit(root, obj[root], indent);
  return lines.join('\n');
}

const HTML_TO_JSX_ATTRS: Record<string, string> = {
  class: 'className', for: 'htmlFor', tabindex: 'tabIndex', readonly: 'readOnly',
  maxlength: 'maxLength', minlength: 'minLength', autocomplete: 'autoComplete',
  autofocus: 'autoFocus', contenteditable: 'contentEditable', spellcheck: 'spellCheck',
  colspan: 'colSpan', rowspan: 'rowSpan', usemap: 'useMap',
  'accept-charset': 'acceptCharset', 'http-equiv': 'httpEquiv',
};

function htmlToJsx(s: string): string {
  s = s.replace(/\s([a-zA-Z-]+)(\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?/g, (_, name: string, val?: string) => {
    const key = name.toLowerCase();
    const mapped = HTML_TO_JSX_ATTRS[key] || (key.startsWith('data-') || key.startsWith('aria-') ? key : camel(key));
    return ' ' + mapped + (val || '');
  });
  for (const tag of ['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'param', 'source', 'track', 'wbr']) {
    s = s.replace(new RegExp(`<${tag}([^>/]*)(?<!/)>`, 'gi'), `<${tag}$1 />`);
  }
  s = s.replace(/style\s*=\s*"([^"]*)"/g, (_, css: string) => {
    const pairs = css
      .split(';')
      .map((p) => p.trim())
      .filter(Boolean)
      .map((p) => {
        const [k, ...rest] = p.split(':');
        return `${camel(k.trim())}: ${JSON.stringify(rest.join(':').trim())}`;
      });
    return `style={{ ${pairs.join(', ')} }}`;
  });
  return s;
}

function jsxToHtml(s: string): string {
  const inv = Object.fromEntries(Object.entries(HTML_TO_JSX_ATTRS).map(([h, j]) => [j, h]));
  s = s.replace(/style=\{\{([^}]*)\}\}/g, (_, body: string) => {
    const parts = body
      .split(',')
      .map((p) => p.trim())
      .filter(Boolean)
      .map((p) => {
        const m = p.match(/^(\w+)\s*:\s*(.+)$/);
        if (!m) return '';
        const key = m[1].replace(/([A-Z])/g, '-$1').toLowerCase();
        let val = m[2].trim();
        if (/^".*"$/.test(val) || /^'.*'$/.test(val)) val = val.slice(1, -1);
        return `${key}: ${val}`;
      })
      .filter(Boolean);
    return `style="${parts.join('; ')}"`;
  });
  s = s.replace(/\s([a-zA-Z]+)(\s*=\s*(?:"[^"]*"|'[^']*'|\{[^}]*\}))?/g, (_, name: string, val?: string) => {
    const key = inv[name] || name.replace(/([A-Z])/g, '-$1').toLowerCase();
    return ' ' + key + (val || '');
  });
  return s;
}

export const TEXT_TOOLS: TextTool[] = [
  {
    id: 'case', name: 'Case converter', group: 'Transform', sync: true,
    options: [{ key: 'mode', type: 'select', label: 'Mode', default: 'upper', values: CASE_MODES }],
    run: (s, o) => toCase(s, String(o.mode)),
  },
  {
    id: 'base64', name: 'Base64', group: 'Encode', sync: true,
    options: [{ key: 'mode', type: 'select', label: 'Mode', default: 'encode', values: [['encode', 'Encode'], ['decode', 'Decode']] }],
    run: (s, o) => (o.mode === 'encode' ? b64EncodeUtf8(s) : b64DecodeUtf8(s)),
  },
  {
    id: 'url', name: 'URL encode/decode', group: 'Encode', sync: true,
    options: [
      { key: 'mode', type: 'select', label: 'Mode', default: 'encode', values: [['encode', 'Encode'], ['decode', 'Decode']] },
      { key: 'full', type: 'select', label: 'Scope', default: 'component', values: [['component', 'Component'], ['full', 'Full URI']] },
    ],
    run: (s, o) => {
      const fn = o.mode === 'encode' ? (o.full === 'full' ? encodeURI : encodeURIComponent) : o.full === 'full' ? decodeURI : decodeURIComponent;
      return fn(s);
    },
  },
  {
    id: 'json', name: 'JSON format', group: 'Encode', sync: true,
    options: [
      { key: 'mode', type: 'select', label: 'Mode', default: 'pretty', values: [['pretty', 'Pretty'], ['minify', 'Minify'], ['sort', 'Sort keys + pretty']] },
      { key: 'indent', type: 'select', label: 'Indent', default: '2', values: [['2', '2 spaces'], ['4', '4 spaces'], ['\t', 'Tab']] },
    ],
    run: (s, o) => {
      if (!s.trim()) return '';
      const v = JSON.parse(s);
      const ind = o.indent === '\t' ? '\t' : parseInt(String(o.indent), 10);
      if (o.mode === 'minify') return JSON.stringify(v);
      return JSON.stringify(o.mode === 'sort' ? sortKeys(v) : v, null, ind);
    },
  },
  {
    id: 'hash', name: 'Hash', group: 'Encode', sync: false,
    options: [{ key: 'algo', type: 'select', label: 'Algorithm', default: 'SHA-256', values: [['MD5', 'MD5'], ['SHA-1', 'SHA-1'], ['SHA-256', 'SHA-256'], ['SHA-512', 'SHA-512']] }],
    run: (s, o) => hashStr(s, String(o.algo)),
  },
  {
    id: 'sort', name: 'Sort lines', group: 'Lines', sync: true,
    options: [
      { key: 'dir', type: 'select', label: 'Direction', default: 'asc', values: [['asc', 'Ascending'], ['desc', 'Descending']] },
      { key: 'ci', type: 'check', label: 'Case insensitive', default: false },
      { key: 'nat', type: 'check', label: 'Natural (numeric-aware)', default: false },
    ],
    run: (s, o) => {
      const lines = splitLines(s);
      const coll = new Intl.Collator(undefined, { sensitivity: o.ci ? 'base' : 'variant', numeric: Boolean(o.nat) });
      lines.sort(coll.compare);
      if (o.dir === 'desc') lines.reverse();
      return joinLines(lines);
    },
  },
  {
    id: 'dedupe', name: 'Dedupe lines', group: 'Lines', sync: true,
    options: [{ key: 'ci', type: 'check', label: 'Case insensitive', default: false }],
    run: (s, o) => {
      const seen = new Set<string>();
      const out: string[] = [];
      for (const l of splitLines(s)) {
        const k = o.ci ? l.toLowerCase() : l;
        if (!seen.has(k)) { seen.add(k); out.push(l); }
      }
      return joinLines(out);
    },
  },
  { id: 'reverse', name: 'Reverse lines', group: 'Lines', sync: true, run: (s) => joinLines(splitLines(s).reverse()) },
  {
    id: 'shuffle', name: 'Shuffle lines', group: 'Lines', sync: true,
    run: (s) => {
      const a = splitLines(s);
      for (let i = a.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [a[i], a[j]] = [a[j], a[i]];
      }
      return joinLines(a);
    },
  },
  {
    id: 'trim', name: 'Trim lines', group: 'Lines', sync: true,
    options: [{ key: 'side', type: 'select', label: 'Side', default: 'both', values: [['both', 'Both'], ['left', 'Leading'], ['right', 'Trailing']] }],
    run: (s, o) => joinLines(splitLines(s).map((l) => (o.side === 'left' ? l.replace(/^\s+/, '') : o.side === 'right' ? l.replace(/\s+$/, '') : l.trim()))),
  },
  {
    id: 'rmempty', name: 'Remove empty lines', group: 'Lines', sync: true,
    options: [{ key: 'ws', type: 'check', label: 'Treat whitespace-only as empty', default: true }],
    run: (s, o) => joinLines(splitLines(s).filter((l) => (o.ws ? l.trim() !== '' : l !== ''))),
  },
  {
    id: 'count', name: 'Count', group: 'Lines', sync: true,
    run: (s) => {
      const bytes = new TextEncoder().encode(s).length;
      const chars = [...s].length;
      const words = (s.match(/\S+/g) || []).length;
      const lines = s === '' ? 0 : splitLines(s).length;
      return `Characters: ${chars}\nBytes (UTF-8): ${bytes}\nWords: ${words}\nLines: ${lines}`;
    },
  },
  {
    id: 'split', name: 'Split into lines', group: 'Lines', sync: true,
    options: [
      { key: 'sep', type: 'select', label: 'Separator', default: 'space', values: [['space', 'Whitespace'], ['comma', 'Comma'], ['tab', 'Tab'], ['custom', 'Custom']] },
      { key: 'custom', type: 'text', label: 'Custom separator', default: ',' },
      { key: 'keepEmpty', type: 'check', label: 'Keep empty tokens', default: false },
    ],
    run: (s, o) => {
      const re = o.sep === 'space' ? /\s+/ : o.sep === 'comma' ? /,/ : o.sep === 'tab' ? /\t/ : String(o.custom || ',');
      const parts = s.split(re);
      return joinLines(o.keepEmpty ? parts : parts.filter((x) => x !== ''));
    },
  },
  {
    id: 'join', name: 'Join lines', group: 'Lines', sync: true,
    options: [
      { key: 'sep', type: 'select', label: 'Separator', default: 'space', values: [['space', 'Space'], ['comma', ','], ['commaSpace', ', '], ['tab', 'Tab'], ['none', '(none)'], ['custom', 'Custom']] },
      { key: 'custom', type: 'text', label: 'Custom separator', default: ', ' },
      { key: 'skipEmpty', type: 'check', label: 'Skip empty lines', default: true },
    ],
    run: (s, o) => {
      const map: Record<string, string> = { space: ' ', comma: ',', commaSpace: ', ', tab: '\t', none: '' };
      const sep = o.sep === 'custom' ? String(o.custom ?? '') : map[String(o.sep)] ?? ' ';
      let lines = splitLines(s);
      if (o.skipEmpty) lines = lines.filter((l) => l.trim() !== '');
      return lines.join(sep);
    },
  },
  {
    id: 'prefix', name: 'Prefix / Suffix lines', group: 'Lines', sync: true,
    options: [
      { key: 'prefix', type: 'text', label: 'Prefix', default: '' },
      { key: 'suffix', type: 'text', label: 'Suffix', default: '' },
      { key: 'skipEmpty', type: 'check', label: 'Skip empty lines', default: true },
    ],
    run: (s, o) => joinLines(splitLines(s).map((l) => (o.skipEmpty && l.trim() === '' ? l : `${String(o.prefix || '')}${l}${String(o.suffix || '')}`))),
  },
  {
    id: 'wrap', name: 'Wrap each line', group: 'Lines', sync: true,
    options: [
      { key: 'left', type: 'text', label: 'Left', default: "'" },
      { key: 'right', type: 'text', label: 'Right', default: "'" },
      { key: 'join', type: 'text', label: 'Join with (optional)', default: ', ' },
      { key: 'skipEmpty', type: 'check', label: 'Skip empty lines', default: true },
    ],
    run: (s, o) => {
      let lines = splitLines(s);
      if (o.skipEmpty) lines = lines.filter((l) => l.trim() !== '');
      const wrapped = lines.map((l) => `${String(o.left || '')}${l}${String(o.right || '')}`);
      return o.join ? wrapped.join(String(o.join)) : joinLines(wrapped);
    },
  },
  {
    id: 'number', name: 'Number lines', group: 'Lines', sync: true,
    options: [
      { key: 'start', type: 'text', label: 'Start at', default: '1' },
      { key: 'sep', type: 'text', label: 'Separator', default: '. ' },
      { key: 'pad', type: 'check', label: 'Zero-pad to width', default: false },
    ],
    run: (s, o) => {
      const lines = splitLines(s);
      const start = parseInt(String(o.start), 10) || 1;
      const width = String(start + lines.length - 1).length;
      return joinLines(lines.map((l, i) => {
        const n = String(start + i);
        return (o.pad ? n.padStart(width, '0') : n) + String(o.sep ?? '') + l;
      }));
    },
  },
  {
    id: 'filter', name: 'Filter lines', group: 'Lines', sync: true,
    options: [
      { key: 'mode', type: 'select', label: 'Keep', default: 'contains', values: [['contains', 'Contains'], ['notContains', 'Not contains'], ['starts', 'Starts with'], ['ends', 'Ends with']] },
      { key: 'needle', type: 'text', label: 'Substring', default: '' },
      { key: 'ci', type: 'check', label: 'Case insensitive', default: false },
    ],
    run: (s, o) => {
      const needle = o.ci ? String(o.needle || '').toLowerCase() : String(o.needle || '');
      if (!needle) return s;
      return joinLines(splitLines(s).filter((l) => {
        const x = o.ci ? l.toLowerCase() : l;
        if (o.mode === 'contains') return x.includes(needle);
        if (o.mode === 'notContains') return !x.includes(needle);
        if (o.mode === 'starts') return x.startsWith(needle);
        if (o.mode === 'ends') return x.endsWith(needle);
        return true;
      }));
    },
  },
  {
    id: 'indent', name: 'Indent / Dedent', group: 'Lines', sync: true,
    options: [
      { key: 'mode', type: 'select', label: 'Mode', default: 'indent', values: [['indent', 'Indent'], ['dedent', 'Dedent']] },
      { key: 'n', type: 'text', label: 'Spaces', default: '2' },
    ],
    run: (s, o) => {
      const n = Math.max(0, parseInt(String(o.n), 10) || 0);
      if (o.mode === 'indent') {
        const pad = ' '.repeat(n);
        return joinLines(splitLines(s).map((l) => (l === '' ? l : pad + l)));
      }
      const re = new RegExp(`^ {0,${n}}`);
      return joinLines(splitLines(s).map((l) => l.replace(re, '')));
    },
  },
  {
    id: 'j2y', name: 'JSON → YAML', group: 'Convert', sync: true,
    run: (s) => (s.trim() ? jsyaml.dump(JSON.parse(s), { indent: 2, lineWidth: 120 }) : ''),
  },
  {
    id: 'y2j', name: 'YAML → JSON', group: 'Convert', sync: true,
    options: [{ key: 'indent', type: 'select', label: 'Indent', default: '2', values: [['2', '2 spaces'], ['4', '4 spaces'], ['0', 'Minify']] }],
    run: (s, o) => {
      if (!s.trim()) return '';
      const v = jsyaml.load(s);
      const i = parseInt(String(o.indent), 10);
      return i === 0 ? JSON.stringify(v) : JSON.stringify(v, null, i);
    },
  },
  {
    id: 'j2t', name: 'JSON → TOML', group: 'Convert', sync: true,
    run: (s) => (s.trim() ? tomlStringify(JSON.parse(s)) : ''),
  },
  {
    id: 't2j', name: 'TOML → JSON', group: 'Convert', sync: true,
    options: [{ key: 'indent', type: 'select', label: 'Indent', default: '2', values: [['2', '2 spaces'], ['4', '4 spaces'], ['0', 'Minify']] }],
    run: (s, o) => {
      if (!s.trim()) return '';
      const v = tomlParse(s);
      const i = parseInt(String(o.indent), 10);
      return i === 0 ? JSON.stringify(v) : JSON.stringify(v, null, i);
    },
  },
  {
    id: 'j2go', name: 'JSON → Go struct', group: 'Convert', sync: true,
    options: [{ key: 'name', type: 'text', label: 'Root name', default: 'Root' }],
    run: (s, o) => (s.trim() ? jsonToGo(JSON.parse(s), String(o.name || 'Root')) : ''),
  },
  {
    id: 'j2ts', name: 'JSON → TypeScript', group: 'Convert', sync: true,
    options: [{ key: 'name', type: 'text', label: 'Root name', default: 'Root' }],
    run: (s, o) => (s.trim() ? jsonToTS(JSON.parse(s), String(o.name || 'Root')) : ''),
  },
  {
    id: 'c2j', name: 'CSV → JSON', group: 'Convert', sync: true,
    options: [{ key: 'header', type: 'check', label: 'First row is header', default: true }],
    run: (s, o) => {
      if (!s.trim()) return '';
      const rows = csvParse(s);
      if (!rows.length) return '[]';
      if (o.header) {
        const h = rows[0];
        return JSON.stringify(rows.slice(1).map((r) => Object.fromEntries(h.map((k, i) => [k, r[i] ?? '']))), null, 2);
      }
      return JSON.stringify(rows, null, 2);
    },
  },
  {
    id: 'j2c', name: 'JSON → CSV', group: 'Convert', sync: true,
    run: (s) => {
      if (!s.trim()) return '';
      const v = JSON.parse(s);
      if (!Array.isArray(v)) throw new Error('Input must be a JSON array');
      if (!v.length) return '';
      if (typeof v[0] === 'object' && !Array.isArray(v[0])) {
        const keys = [...new Set(v.flatMap((r: Record<string, unknown>) => Object.keys(r)))];
        return csvStringify([keys, ...v.map((r: Record<string, unknown>) => keys.map((k) => r[k] ?? ''))]);
      }
      return csvStringify(v);
    },
  },
  {
    id: 'c2md', name: 'CSV → Markdown table', group: 'Convert', sync: true,
    run: (s) => {
      if (!s.trim()) return '';
      const rows = csvParse(s);
      if (!rows.length) return '';
      const cols = rows[0].length;
      const esc = (x: unknown) => String(x ?? '').replace(/\|/g, '\\|');
      const out = [
        '| ' + rows[0].map(esc).join(' | ') + ' |',
        '| ' + Array(cols).fill('---').join(' | ') + ' |',
      ];
      for (const r of rows.slice(1)) {
        const padded = [...r];
        while (padded.length < cols) padded.push('');
        out.push('| ' + padded.map(esc).join(' | ') + ' |');
      }
      return out.join('\n');
    },
  },
  {
    id: 'x2j', name: 'XML → JSON', group: 'Convert', sync: true,
    run: (s) => (s.trim() ? JSON.stringify(xmlParse(s), null, 2) : ''),
  },
  {
    id: 'j2x', name: 'JSON → XML', group: 'Convert', sync: true,
    run: (s) => (s.trim() ? `<?xml version="1.0" encoding="UTF-8"?>\n${jsonToXml(JSON.parse(s))}` : ''),
  },
  {
    id: 'sqlfmt', name: 'SQL formatter', group: 'Convert', sync: true,
    options: [
      { key: 'dialect', type: 'select', label: 'Dialect', default: 'sql', values: [['sql', 'Standard'], ['postgresql', 'PostgreSQL'], ['mysql', 'MySQL'], ['sqlite', 'SQLite'], ['bigquery', 'BigQuery']] },
      { key: 'tabWidth', type: 'select', label: 'Tab width', default: '2', values: [['2', '2 spaces'], ['4', '4 spaces']] },
    ],
    run: (s, o) =>
      s.trim()
        ? formatSql(s, {
            language: String(o.dialect) as 'sql' | 'postgresql' | 'mysql' | 'sqlite' | 'bigquery',
            tabWidth: parseInt(String(o.tabWidth), 10),
            keywordCase: 'upper',
          })
        : '',
  },
  { id: 'h2jsx', name: 'HTML → JSX', group: 'Convert', sync: true, run: (s) => htmlToJsx(s) },
  { id: 'jsx2h', name: 'JSX → HTML', group: 'Convert', sync: true, run: (s) => jsxToHtml(s) },
];
