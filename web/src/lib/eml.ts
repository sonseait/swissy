export interface ParsedEmail {
  html: string;
  text: string;
  attachments: { type: string; name: string }[];
}

export function parseEml(raw: string): ParsedEmail {
  const out: ParsedEmail = { html: '', text: '', attachments: [] };
  const { headers, body } = splitHeadersBody(raw);
  const ct = headers['content-type'] || 'text/plain';
  const cte = (headers['content-transfer-encoding'] || '7bit').toLowerCase();
  walkPart(ct, cte, body, out);
  return out;
}

function splitHeadersBody(raw: string): { headers: Record<string, string>; body: string } {
  const m = raw.match(/\r?\n\r?\n/);
  const headStr = m && m.index !== undefined ? raw.slice(0, m.index) : raw;
  const body = m && m.index !== undefined ? raw.slice(m.index + m[0].length) : '';
  const headers: Record<string, string> = {};
  let cur = '';
  for (const ln of headStr.split(/\r?\n/)) {
    if (/^[ \t]/.test(ln)) {
      cur += ' ' + ln.trim();
      continue;
    }
    if (cur) pushHeader(headers, cur);
    cur = ln;
  }
  if (cur) pushHeader(headers, cur);
  return { headers, body };
}

function pushHeader(headers: Record<string, string>, line: string): void {
  const i = line.indexOf(':');
  if (i < 0) return;
  headers[line.slice(0, i).trim().toLowerCase()] = line.slice(i + 1).trim();
}

function parseContentType(v: string): { type: string; params: Record<string, string> } {
  const parts = v.split(';').map((s) => s.trim());
  const type = (parts[0] || 'text/plain').toLowerCase();
  const params: Record<string, string> = {};
  for (let i = 1; i < parts.length; i++) {
    const eq = parts[i].indexOf('=');
    if (eq < 0) continue;
    let val = parts[i].slice(eq + 1).trim();
    if (val.startsWith('"') && val.endsWith('"')) val = val.slice(1, -1);
    params[parts[i].slice(0, eq).trim().toLowerCase()] = val;
  }
  return { type, params };
}

function walkPart(ctRaw: string, cte: string, body: string, out: ParsedEmail): void {
  const { type, params } = parseContentType(ctRaw);
  if (type.startsWith('multipart/')) {
    if (!params.boundary) return;
    for (const part of splitMultipart(body, params.boundary)) {
      const parsed = splitHeadersBody(part);
      walkPart(
        parsed.headers['content-type'] || 'text/plain',
        (parsed.headers['content-transfer-encoding'] || '7bit').toLowerCase(),
        parsed.body,
        out,
      );
    }
    return;
  }
  const decoded = decodeBody(body, cte, params.charset);
  if (type === 'text/html') {
    if (!out.html) out.html = decoded;
  } else if (type === 'text/plain') {
    if (!out.text) out.text = decoded;
  } else {
    out.attachments.push({ type, name: params.name || 'attachment' });
  }
}

function splitMultipart(body: string, boundary: string): string[] {
  const delim = '--' + boundary;
  const end = delim + '--';
  const parts: string[] = [];
  let cur: string[] | null = null;
  for (const ln of body.split(/\r?\n/)) {
    const trimmed = ln.replace(/\s+$/, '');
    if (trimmed === delim || trimmed === end) {
      if (cur !== null) parts.push(cur.join('\r\n'));
      cur = trimmed === delim ? [] : null;
    } else if (cur !== null) {
      cur.push(ln);
    }
  }
  return parts;
}

function decodeBody(body: string, cte: string, charset?: string): string {
  let bytes: Uint8Array;
  if (cte === 'base64') {
    const clean = body.replace(/\s+/g, '');
    try {
      bytes = Uint8Array.from(atob(clean), (c) => c.charCodeAt(0));
    } catch {
      return body;
    }
  } else if (cte === 'quoted-printable') {
    const str = body
      .replace(/=\r?\n/g, '')
      .replace(/=([0-9A-Fa-f]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16)));
    bytes = new Uint8Array([...str].map((c) => c.charCodeAt(0)));
  } else {
    return body;
  }
  try {
    return new TextDecoder((charset || 'utf-8').toLowerCase(), { fatal: false }).decode(bytes);
  } catch {
    return new TextDecoder('utf-8', { fatal: false }).decode(bytes);
  }
}

export function wrapEmailHtml(html: string): string {
  return `<!doctype html><html><head><meta charset="utf-8" />
<style>
  :root { color-scheme: light; }
  html, body {
    background: #ffffff; color: #1c1512;
    font-family: Inter, -apple-system, "Segoe UI", Roboto, sans-serif;
    font-size: 14px; line-height: 1.6;
    margin: 0; padding: 16px 20px;
  }
  a { color: #a84c2e; }
  img { max-width: 100%; height: auto; }
  table { border-collapse: collapse; max-width: 100%; }
</style>
</head><body>${html}</body></html>`;
}
