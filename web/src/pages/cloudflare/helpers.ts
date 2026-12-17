export const CF_RECORD_TYPES = [
  'A',
  'AAAA',
  'CNAME',
  'TXT',
  'MX',
  'NS',
  'PTR',
  'CAA',
  'SRV',
] as const;

export const CF_PROXYABLE_TYPES = new Set(['A', 'AAAA', 'CNAME']);
export const CF_PRIORITY_TYPES = new Set(['MX', 'SRV', 'URI']);

export const CF_TTL_OPTIONS = [
  { value: '1', label: 'Auto' },
  { value: '60', label: '1 min' },
  { value: '120', label: '2 min' },
  { value: '300', label: '5 min' },
  { value: '600', label: '10 min' },
  { value: '900', label: '15 min' },
  { value: '1800', label: '30 min' },
  { value: '3600', label: '1 hour' },
  { value: '7200', label: '2 hours' },
  { value: '18000', label: '5 hours' },
  { value: '43200', label: '12 hours' },
  { value: '86400', label: '1 day' },
];

export const CF_PLACEHOLDERS: Record<string, string> = {
  A: '192.0.2.1',
  AAAA: '2001:db8::1',
  CNAME: 'target.example.com or @',
  TXT: 'v=spf1 include:_spf.{{domain}} ~all',
  MX: 'mail.{{domain}}',
  NS: 'ns1.example.com',
  PTR: 'host.example.com',
  CAA: '0 issue "letsencrypt.org"',
  SRV: '0 443 target.example.com',
};

const ACCOUNT_COLORS = [
  '#c45f3b',
  '#46b884',
  '#7c6be6',
  '#d98b3c',
  '#3f9bd9',
  '#d45d8b',
  '#68a846',
  '#a66fd9',
];

export function zoneKey(accountId: string, zoneId: string): string {
  return `${accountId}:${zoneId}`;
}

export function accountColor(accountId: string, allIds: string[]): string {
  const idx = allIds.indexOf(accountId);
  if (idx >= 0) return ACCOUNT_COLORS[idx % ACCOUNT_COLORS.length];
  let h = 0;
  for (let i = 0; i < accountId.length; i++) h = ((h << 5) - h + accountId.charCodeAt(i)) | 0;
  return ACCOUNT_COLORS[Math.abs(h) % ACCOUNT_COLORS.length];
}

export function formatTTL(ttl: number): string {
  if (!ttl || ttl === 1) return 'Auto';
  if (ttl < 60) return `${ttl}s`;
  if (ttl < 3600) return `${Math.round(ttl / 60)}m`;
  if (ttl < 86400) {
    const h = ttl / 3600;
    return Number.isInteger(h) ? `${h}h` : `${h.toFixed(1)}h`;
  }
  const d = ttl / 86400;
  return Number.isInteger(d) ? `${d}d` : `${d.toFixed(1)}d`;
}

export function shortHost(fqdn: string, zoneName: string): { host: string; suffix: string } {
  const n = (fqdn || '').replace(/\.$/, '');
  const z = (zoneName || '').replace(/\.$/, '');
  if (!z) return { host: n, suffix: '' };
  if (n.toLowerCase() === z.toLowerCase()) return { host: '@', suffix: `.${z}` };
  if (n.toLowerCase().endsWith(`.${z.toLowerCase()}`)) {
    return { host: n.slice(0, n.length - z.length - 1), suffix: `.${z}` };
  }
  return { host: n, suffix: '' };
}

export function expandNamePreview(raw: string, zoneName: string): string {
  const n = (raw || '').trim().replace(/\.$/, '');
  const z = (zoneName || '').trim().replace(/\.$/, '');
  if (!n || n === '@') return z;
  if (!z || n.toLowerCase() === z.toLowerCase() || n.toLowerCase().endsWith(`.${z.toLowerCase()}`)) {
    return n;
  }
  return `${n}.${z}`;
}
