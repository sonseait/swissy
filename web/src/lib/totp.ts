const BASE32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

function decodeBase32(raw: string): Uint8Array<ArrayBuffer> {
  const cleaned = raw.replace(/=+$/, '').replace(/\s+/g, '').toUpperCase();
  const out: number[] = [];
  let bits = 0;
  let val = 0;
  for (const ch of cleaned) {
    const idx = BASE32.indexOf(ch);
    if (idx < 0) throw new Error('Invalid base32 secret');
    val = (val << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bits -= 8;
      out.push((val >> bits) & 0xff);
    }
  }
  const buf = new ArrayBuffer(out.length);
  const bytes = new Uint8Array(buf);
  bytes.set(out);
  return bytes;
}

export function totpStep(now = Date.now()): number {
  return Math.floor(now / 30000);
}

export function totpSecondsLeft(now = Date.now()): number {
  return 30 - (Math.floor(now / 1000) % 30);
}

export async function generateTOTP(secretBase32: string, now = Date.now()): Promise<string> {
  const key = decodeBase32(secretBase32);
  const counter = totpStep(now);
  const buf = new ArrayBuffer(8);
  const dv = new DataView(buf);
  dv.setUint32(4, counter & 0xffffffff);
  dv.setUint32(0, Math.floor(counter / 0x100000000));
  const cryptoKey = await crypto.subtle.importKey(
    'raw',
    key,
    { name: 'HMAC', hash: 'SHA-1' },
    false,
    ['sign'],
  );
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', cryptoKey, buf));
  const offset = sig[sig.length - 1] & 0x0f;
  const code =
    ((sig[offset] & 0x7f) << 24) |
    ((sig[offset + 1] & 0xff) << 16) |
    ((sig[offset + 2] & 0xff) << 8) |
    (sig[offset + 3] & 0xff);
  return String(code % 1000000).padStart(6, '0');
}

export function formatOTP(code: string): string {
  return code.length === 6 ? `${code.slice(0, 3)} ${code.slice(3)}` : code;
}

const BASE32_RE = /^[A-Z2-7]+=*$/;

export function parseSecretInput(input: string): { secret: string; name: string } | null {
  const s = input.trim();
  if (!s) return null;
  if (s.toLowerCase().startsWith('otpauth://')) {
    try {
      const u = new URL(s);
      const sec = (u.searchParams.get('secret') || '').replace(/\s+/g, '').toUpperCase();
      if (!sec || !BASE32_RE.test(sec)) return null;
      let label = decodeURIComponent(u.pathname.replace(/^\//, ''));
      const colon = label.indexOf(':');
      if (colon >= 0) label = label.slice(colon + 1).trim();
      const issuer = u.searchParams.get('issuer') || '';
      if (issuer && label) label = `${issuer} (${label})`;
      else if (issuer) label = issuer;
      return { secret: sec, name: label };
    } catch {
      return null;
    }
  }
  const normalized = s.replace(/[\s-]+/g, '').toUpperCase();
  if (!BASE32_RE.test(normalized)) return null;
  return { secret: normalized, name: '' };
}
