const DB_NAME = 'swissy';
const RECENT_STORE = 'recent';
const TZ_STORE = 'timezones';

export interface RecentMailbox {
  addr: string;
  id: string;
  at: number;
}

export interface PinnedTimezone {
  name: string;
  order: number;
}

const DEFAULT_TZS = [
  'UTC',
  'Asia/Ho_Chi_Minh',
  'America/New_York',
  'Europe/London',
  'Asia/Tokyo',
];

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 2);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(RECENT_STORE)) {
        db.createObjectStore(RECENT_STORE, { keyPath: 'addr' });
      }
      if (!db.objectStoreNames.contains(TZ_STORE)) {
        db.createObjectStore(TZ_STORE, { keyPath: 'name' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function recentPut(addr: string, id: string): Promise<void> {
  const db = await openDB();
  await new Promise<void>((res, rej) => {
    const tx = db.transaction(RECENT_STORE, 'readwrite');
    tx.objectStore(RECENT_STORE).put({ addr, id: id || '', at: Date.now() });
    tx.oncomplete = () => res();
    tx.onerror = () => rej(tx.error);
  });
}

export async function recentDelete(addr: string): Promise<void> {
  const db = await openDB();
  await new Promise<void>((res, rej) => {
    const tx = db.transaction(RECENT_STORE, 'readwrite');
    tx.objectStore(RECENT_STORE).delete(addr);
    tx.oncomplete = () => res();
    tx.onerror = () => rej(tx.error);
  });
}

export async function recentAll(): Promise<RecentMailbox[]> {
  const db = await openDB();
  return new Promise((res, rej) => {
    const tx = db.transaction(RECENT_STORE, 'readonly');
    const req = tx.objectStore(RECENT_STORE).getAll();
    req.onsuccess = () =>
      res((req.result as RecentMailbox[]).sort((a, b) => b.at - a.at));
    req.onerror = () => rej(req.error);
  });
}

export async function tzAll(): Promise<PinnedTimezone[]> {
  const db = await openDB();
  return new Promise((res, rej) => {
    const tx = db.transaction(TZ_STORE, 'readonly');
    const req = tx.objectStore(TZ_STORE).getAll();
    req.onsuccess = () =>
      res((req.result as PinnedTimezone[]).sort((a, b) => (a.order ?? 0) - (b.order ?? 0)));
    req.onerror = () => rej(req.error);
  });
}

export async function tzPut(name: string, order: number): Promise<void> {
  const db = await openDB();
  await new Promise<void>((res, rej) => {
    const tx = db.transaction(TZ_STORE, 'readwrite');
    tx.objectStore(TZ_STORE).put({ name, order });
    tx.oncomplete = () => res();
    tx.onerror = () => rej(tx.error);
  });
}

export async function tzDelete(name: string): Promise<void> {
  const db = await openDB();
  await new Promise<void>((res, rej) => {
    const tx = db.transaction(TZ_STORE, 'readwrite');
    tx.objectStore(TZ_STORE).delete(name);
    tx.oncomplete = () => res();
    tx.onerror = () => rej(tx.error);
  });
}

export async function tzSeedIfEmpty(): Promise<PinnedTimezone[]> {
  const existing = await tzAll();
  if (existing.length) return existing;
  for (let i = 0; i < DEFAULT_TZS.length; i++) {
    await tzPut(DEFAULT_TZS[i], i);
  }
  return tzAll();
}
