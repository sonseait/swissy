import type { IconSvgElement } from '@hugeicons/react';
import {
  Clock01Icon,
  CloudServerIcon,
  DashboardSquare01Icon,
  FileEditIcon,
  Image01Icon,
  Key01Icon,
  LockPasswordIcon,
  Mail01Icon,
  Note01Icon,
  QrCodeIcon,
  TextFontIcon,
  WebhookIcon,
} from '@hugeicons/core-free-icons';

export type RouteKey =
  | 'overview'
  | 'totps'
  | 'mails'
  | 'logins'
  | 'cloudflare'
  | 'text'
  | 'time'
  | 'image'
  | 'md'
  | 'qr'
  | 'pastes'
  | 'webhooks';

export interface NavItem {
  key: RouteKey;
  label: string;
  section: 'WORKSPACE' | 'DEV TOOLS' | 'CAPTURE';
  description: string;
  icon: IconSvgElement;
}

export const NAV_ITEMS: NavItem[] = [
  {
    key: 'overview',
    label: 'Overview',
    section: 'WORKSPACE',
    description: 'Workspace summary and quick shortcuts',
    icon: DashboardSquare01Icon,
  },
  {
    key: 'cloudflare',
    label: 'Cloudflare',
    section: 'WORKSPACE',
    description: 'Multi-account domain & batch DNS manager',
    icon: CloudServerIcon,
  },
  {
    key: 'totps',
    label: 'TOTPs',
    section: 'WORKSPACE',
    description: 'Time-based one-time passwords',
    icon: LockPasswordIcon,
  },
  {
    key: 'logins',
    label: 'Logins',
    section: 'WORKSPACE',
    description: 'Credentials vault with built-in OTP',
    icon: Key01Icon,
  },
  {
    key: 'mails',
    label: 'Mails',
    section: 'WORKSPACE',
    description: 'Temporary SMTP mailboxes & live inbox',
    icon: Mail01Icon,
  },
  {
    key: 'text',
    label: 'Text',
    section: 'DEV TOOLS',
    description: 'Format, encode, hash & convert text',
    icon: TextFontIcon,
  },
  {
    key: 'time',
    label: 'Time',
    section: 'DEV TOOLS',
    description: 'World clocks & timestamp converter',
    icon: Clock01Icon,
  },
  {
    key: 'image',
    label: 'Image',
    section: 'DEV TOOLS',
    description: 'Crop, resize & convert PNG/JPEG/WebP',
    icon: Image01Icon,
  },
  {
    key: 'md',
    label: 'Markdown',
    section: 'DEV TOOLS',
    description: 'Live GFM preview & PDF print',
    icon: FileEditIcon,
  },
  {
    key: 'qr',
    label: 'QR codes',
    section: 'DEV TOOLS',
    description: 'Generate downloadable PNG QR codes',
    icon: QrCodeIcon,
  },
  {
    key: 'pastes',
    label: 'Pastes',
    section: 'CAPTURE',
    description: 'Shareable syntax-highlighted snippets',
    icon: Note01Icon,
  },
  {
    key: 'webhooks',
    label: 'Webhooks',
    section: 'CAPTURE',
    description: 'Capture & inspect inbound HTTP requests',
    icon: WebhookIcon,
  },
];

export const NAV_GROUPS: ('WORKSPACE' | 'DEV TOOLS' | 'CAPTURE')[] = [
  'WORKSPACE',
  'DEV TOOLS',
  'CAPTURE',
];

export function parseHashRoute(): { route: RouteKey; rest: string[] } {
  const raw = window.location.hash.replace(/^#/, '') || '/overview';
  const [, first, ...tail] = raw.split('/');
  const cleaned = tail.filter((s) => s && s !== 'undefined' && s !== 'null');
  const valid = NAV_ITEMS.some((n) => n.key === first);
  return {
    route: (valid ? first : 'overview') as RouteKey,
    rest: valid ? cleaned : [],
  };
}

export function navigateTo(route: RouteKey, subPath?: string): void {
  const target = subPath ? `#/${route}/${subPath}` : `#/${route}`;
  if (window.location.hash !== target) {
    window.location.hash = target;
  }
}
