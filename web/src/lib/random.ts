const ADJ = [
  'swift', 'silent', 'brave', 'clever', 'happy', 'lucky', 'bright', 'calm', 'bold', 'gentle',
  'rapid', 'quiet', 'witty', 'keen', 'nimble', 'misty', 'sunny', 'frosty', 'cosmic', 'silver',
  'golden', 'royal', 'amber', 'crimson', 'ivory', 'onyx', 'velvet', 'vivid', 'noble', 'lunar',
  'solar', 'stellar', 'steady', 'warm', 'modern', 'crisp', 'aurora', 'ember', 'cedar', 'copper',
];

const NOUN = [
  'tiger', 'otter', 'raven', 'falcon', 'willow', 'river', 'cedar', 'comet', 'ember', 'harbor',
  'meadow', 'pilot', 'quartz', 'ranger', 'shadow', 'spark', 'storm', 'vortex', 'wolf', 'zephyr',
  'phoenix', 'hawk', 'eagle', 'lynx', 'fox', 'badger', 'heron', 'owl', 'robin', 'finch',
  'summit', 'ridge', 'beacon', 'lantern', 'anchor', 'compass', 'forge', 'prism', 'horizon', 'dawn',
];

function pick<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

export function randomLocalPart(): string {
  const n = Math.floor(Math.random() * 900 + 100);
  return `${pick(ADJ)}.${pick(NOUN)}${n}`;
}

export function randomSlug(): string {
  return `${pick(ADJ)}-${pick(NOUN)}`;
}

export function generatePassword(len = 20): string {
  const chars = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!@#$%^&*()-_=+[]{}:,.?/';
  const arr = new Uint8Array(len);
  crypto.getRandomValues(arr);
  return Array.from(arr, (b) => chars[b % chars.length]).join('');
}

export function parseMailboxAddress(raw: string): { local: string; domain: string } | null {
  const text = String(raw || '').trim().replace(/^mailto:/i, '');
  if (!text.includes('@')) return null;
  const angle = text.match(/<\s*([^<>\s@]+@[^<>\s@]+)\s*>/);
  const candidate = angle ? angle[1] : text.replace(/^["']|["']$/g, '').trim();
  const match = candidate.match(/^\s*([^@\s]+)@([^@\s]+)\s*$/);
  if (!match) return null;
  return {
    local: match[1].toLowerCase(),
    domain: match[2].replace(/[>;,]+$/g, '').toLowerCase(),
  };
}
