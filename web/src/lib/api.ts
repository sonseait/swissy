export interface TOTPEntry {
  id: number;
  name: string;
  remember: string;
  secret: string;
  created_at: string;
  updated_at: string;
}

export interface LoginEntry {
  id: number;
  type: string;
  username: string;
  password: string;
  totp_secret: string;
  public_id: string;
  created_at: string;
  updated_at: string;
}

export interface DomainEntry {
  id: number;
  name: string;
  created_at: string;
}

export interface MailboxEntry {
  id: number;
  addr: string;
  local: string;
  domain: string;
  public_id: string;
  created_at: string;
}

export interface MailEntry {
  id: number;
  mailbox: string;
  sender: string;
  subject: string;
  s3_key: string;
  size: number;
  received_at: string;
}

export interface PasteEntry {
  id: number;
  public_id: string;
  title: string;
  language: string;
  body: string;
  size: number;
  expires_at: string;
  created_at: string;
}

export interface WebhookEntry {
  id: number;
  public_id: string;
  name: string;
  created_at: string;
}

export interface WebhookEvent {
  id: number;
  hook_public_id: string;
  method: string;
  path: string;
  query: string;
  headers: string;
  body: string;
  content_type: string;
  remote_addr: string;
  size: number;
  received_at: string;
}

export interface CloudflareAccount {
  id: number;
  public_id: string;
  name: string;
  auth_type: 'token' | 'global_key';
  email: string;
  secret_hint: string;
  created_at: string;
  updated_at: string;
}

export interface CloudflareZone {
  id: string;
  name: string;
  status: string;
  paused: boolean;
  type: string;
  name_servers: string[];
  plan: string;
  cf_account_id: string;
  cf_account_name: string;
  account_id: string;
  account_name: string;
}

export interface CloudflareZoneError {
  account_id: string;
  account_name: string;
  error: string;
}

export interface CloudflareZonesResponse {
  accounts: CloudflareAccount[];
  zones: CloudflareZone[];
  errors: CloudflareZoneError[];
}

export interface CloudflareDNSRecord {
  id: string;
  zone_id: string;
  zone_name: string;
  type: string;
  name: string;
  content: string;
  proxiable: boolean;
  proxied: boolean;
  ttl: number;
  priority?: number | null;
  comment: string;
  created_on: string;
  modified_on: string;
}

export interface CloudflareBatchResultItem {
  account_id: string;
  account_name: string;
  zone_id: string;
  zone_name: string;
  action: 'create' | 'update' | 'delete' | 'skip' | 'error';
  status: 'ok' | 'planned' | 'skipped' | 'error';
  record_id?: string;
  type?: string;
  name?: string;
  before_content?: string;
  after_content?: string;
  proxied?: boolean;
  ttl?: number;
  message?: string;
}

export interface CloudflareBatchResponse {
  dry_run: boolean;
  mode: string;
  summary: {
    total: number;
    created: number;
    updated: number;
    deleted: number;
    skipped: number;
    failed: number;
  };
  results: CloudflareBatchResultItem[];
}

export async function api<T = unknown>(path: string, opts: RequestInit = {}): Promise<T> {
  const res = await fetch(path, {
    ...opts,
    headers: {
      'Content-Type': 'application/json',
      ...(opts.headers || {}),
    },
  });
  if (!res.ok) {
    const text = (await res.text()).trim();
    throw new Error(text || `HTTP ${res.status}`);
  }
  if (res.status === 204) return undefined as T;
  return res.json() as Promise<T>;
}

export function formatDate(iso: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString();
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}
