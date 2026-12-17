import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActionIcon,
  Group,
  Progress,
  SimpleGrid,
  Stack,
  Text,
  TextInput,
  Tooltip,
} from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { HugeiconsIcon } from '@hugeicons/react';
import {
  Cancel01Icon,
  CheckmarkCircle02Icon,
  Copy01Icon,
  Delete02Icon,
  LockPasswordIcon,
  Search01Icon,
} from '@hugeicons/core-free-icons';
import { PageHeader } from '@/components/PageHeader';
import { api, copyText, formatDate, type TOTPEntry } from '@/lib/api';
import {
  formatOTP,
  generateTOTP,
  parseSecretInput,
  totpSecondsLeft,
  totpStep,
} from '@/lib/totp';

function maskSecret(secret: string): string {
  if (!secret) return '';
  if (secret.length <= 8) return '••••••••';
  return `${secret.slice(0, 4)}••••${secret.slice(-4)}`;
}

export function TOTPsPage() {
  const [entries, setEntries] = useState<TOTPEntry[]>([]);
  const [codes, setCodes] = useState<Record<string, string>>({});
  const [secLeft, setSecLeft] = useState(() => totpSecondsLeft());

  const [secretInput, setSecretInput] = useState('');
  const [rememberInput, setRememberInput] = useState('');
  const [activeId, setActiveId] = useState<number | null>(null);
  const [activeCode, setActiveCode] = useState('------');
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [secretError, setSecretError] = useState('');
  const [search, setSearch] = useState('');

  // Tracks whether `rememberInput` was typed by the user or loaded by clicking a saved item.
  const rememberSourceRef = useRef<'user' | 'loaded'>('user');
  const rememberTimerRef = useRef<number | null>(null);
  const secretInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    api<TOTPEntry[]>('/api/totps')
      .then(setEntries)
      .catch((err) => notifications.show({ color: 'red', message: (err as Error).message }));
  }, []);

  useEffect(() => {
    return () => {
      if (rememberTimerRef.current !== null) clearTimeout(rememberTimerRef.current);
    };
  }, []);

  const parsedInput = useMemo(() => parseSecretInput(secretInput), [secretInput]);

  const activeEntry = useMemo(() => {
    if (activeId !== null) {
      const byId = entries.find((e) => e.id === activeId);
      if (byId) return byId;
    }
    if (parsedInput) {
      return entries.find((e) => e.secret === parsedInput.secret) || null;
    }
    return null;
  }, [activeId, entries, parsedInput]);

  const activeSecret = activeEntry?.secret || parsedInput?.secret || '';
  const activeName = activeEntry?.name || parsedInput?.name || '';
  const activeRemember = rememberInput.trim();

  // Live 1-second countdown and OTP code recomputation for active secret + all saved entries.
  useEffect(() => {
    let lastStep = -1;
    let alive = true;

    const recompute = async (force = false) => {
      const now = Date.now();
      if (!alive) return;
      setSecLeft(totpSecondsLeft(now));
      const step = totpStep(now);
      if (!force && step === lastStep) return;
      lastStep = step;

      if (activeSecret) {
        try {
          const code = await generateTOTP(activeSecret, now);
          if (alive) setActiveCode(code);
        } catch {
          if (alive) setActiveCode('------');
        }
      } else if (alive) {
        setActiveCode('------');
      }

      const next: Record<string, string> = {};
      await Promise.all(
        entries.map(async (e) => {
          try {
            next[String(e.id)] = await generateTOTP(e.secret, now);
          } catch {
            next[String(e.id)] = '------';
          }
        }),
      );
      if (alive) setCodes(next);
    };

    void recompute(true);
    const id = window.setInterval(() => void recompute(false), 1000);
    const onWake = () => {
      if (!document.hidden) void recompute(true);
    };
    document.addEventListener('visibilitychange', onWake);
    window.addEventListener('focus', onWake);
    return () => {
      alive = false;
      clearInterval(id);
      document.removeEventListener('visibilitychange', onWake);
      window.removeEventListener('focus', onWake);
    };
  }, [entries, activeSecret]);

  const saveSecretNow = async (rawSecret: string, explicitRemember?: string) => {
    const parsed = parseSecretInput(rawSecret);
    if (!parsed) {
      if (rawSecret.trim()) setSecretError('Invalid base32 secret or otpauth:// URI');
      return;
    }
    setSecretError('');
    setSaveState('saving');

    const payload: { secret: string; remember?: string } = { secret: rawSecret.trim() };
    if (explicitRemember !== undefined) {
      payload.remember = explicitRemember.trim();
    }

    try {
      const list = await api<TOTPEntry[]>('/api/totps', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      setEntries(list);
      const saved = list.find((e) => e.secret === parsed.secret);
      if (saved) {
        setActiveId(saved.id);
        if (explicitRemember === undefined) {
          setRememberInput(saved.remember || '');
          rememberSourceRef.current = 'loaded';
        }
      }
      setSaveState('saved');
      notifications.show({ message: 'TOTP saved' });
    } catch (err) {
      setSaveState('error');
      setSecretError((err as Error).message);
      notifications.show({ color: 'red', message: (err as Error).message });
    }
  };

  const handleSecretPaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    const pasted = e.clipboardData.getData('text').trim();
    if (!pasted) return;
    const parsed = parseSecretInput(pasted);
    if (!parsed) return;

    e.preventDefault();
    if (rememberTimerRef.current !== null) clearTimeout(rememberTimerRef.current);

    setSecretInput(pasted);
    setSecretError('');

    // If user typed a remember note before pasting a new secret, attach it;
    // otherwise preserve any existing remember note for that secret (or blank for brand new).
    const isNewDifferentSecret = activeEntry ? activeEntry.secret !== parsed.secret : true;
    if (rememberSourceRef.current === 'user' && rememberInput.trim()) {
      void saveSecretNow(pasted, rememberInput);
    } else if (isNewDifferentSecret) {
      const existing = entries.find((x) => x.secret === parsed.secret);
      setRememberInput(existing?.remember || '');
      rememberSourceRef.current = 'loaded';
      void saveSecretNow(pasted);
    } else {
      void saveSecretNow(pasted);
    }
  };

  const handleSecretChange = (val: string) => {
    setSecretInput(val);
    setSecretError('');
    if (!val.trim()) {
      setActiveId(null);
      setSaveState('idle');
      if (rememberSourceRef.current === 'loaded') {
        setRememberInput('');
        rememberSourceRef.current = 'user';
      }
      return;
    }
    const parsed = parseSecretInput(val);
    if (parsed) {
      const existing = entries.find((e) => e.secret === parsed.secret);
      setActiveId(existing ? existing.id : null);
    } else {
      setActiveId(null);
    }
  };

  const handleRememberChange = (val: string) => {
    setRememberInput(val);
    rememberSourceRef.current = 'user';

    if (rememberTimerRef.current !== null) clearTimeout(rememberTimerRef.current);
    if (!secretInput.trim() || !parseSecretInput(secretInput)) return;

    setSaveState('saving');
    const targetId = activeEntry?.id ?? null;
    const currentSecret = secretInput;
    rememberTimerRef.current = window.setTimeout(async () => {
      try {
        if (targetId !== null) {
          const updated = await api<TOTPEntry>(`/api/totps/${targetId}`, {
            method: 'PATCH',
            body: JSON.stringify({ remember: val.trim() }),
          });
          setEntries((prev) => prev.map((e) => (e.id === updated.id ? updated : e)));
          setSaveState('saved');
        } else {
          await saveSecretNow(currentSecret, val);
        }
      } catch (err) {
        setSaveState('error');
        notifications.show({ color: 'red', message: (err as Error).message });
      }
    }, 350);
  };

  const handleCopyActive = async () => {
    if (!activeSecret) return;
    try {
      const fresh = await generateTOTP(activeSecret);
      setActiveCode(fresh);
      const ok = await copyText(fresh);
      notifications.show({ message: ok ? `Copied ${fresh}` : 'Copy failed' });
    } catch {
      notifications.show({ color: 'red', message: 'Failed to generate OTP' });
    }
  };

  const handleSelectItem = async (entry: TOTPEntry) => {
    if (rememberTimerRef.current !== null) clearTimeout(rememberTimerRef.current);
    setActiveId(entry.id);
    setSecretInput(entry.secret);
    setRememberInput(entry.remember || '');
    rememberSourceRef.current = 'loaded';
    setSecretError('');
    setSaveState('idle');

    try {
      const fresh = await generateTOTP(entry.secret);
      setActiveCode(fresh);
      setCodes((prev) => ({ ...prev, [String(entry.id)]: fresh }));
      const ok = await copyText(fresh);
      notifications.show({
        message: ok
          ? `Copied ${fresh}${entry.name || entry.remember ? ` · ${entry.name || entry.remember}` : ''}`
          : 'Copy failed',
      });
    } catch {
      notifications.show({ color: 'red', message: 'Failed to generate OTP' });
    }
  };

  const handleDelete = async (entry: TOTPEntry) => {
    const label = entry.name || entry.remember || maskSecret(entry.secret);
    if (!window.confirm(`Delete TOTP "${label}"?`)) return;
    try {
      await api(`/api/totps/${entry.id}`, { method: 'DELETE' });
      setEntries((prev) => prev.filter((x) => x.id !== entry.id));
      if (activeId === entry.id) {
        setActiveId(null);
        setSecretInput('');
        setRememberInput('');
        rememberSourceRef.current = 'user';
        setSaveState('idle');
      }
      notifications.show({ message: 'TOTP deleted' });
    } catch (err) {
      notifications.show({ color: 'red', message: (err as Error).message });
    }
  };

  const q = search.trim().toLowerCase();
  const visibleEntries = entries.filter(
    (e) =>
      !q ||
      (e.name || '').toLowerCase().includes(q) ||
      (e.remember || '').toLowerCase().includes(q) ||
      e.secret.toLowerCase().includes(q),
  );

  const pct = (secLeft / 30) * 100;
  const low = secLeft <= 5;

  return (
    <Stack gap="lg">
      <PageHeader
        eyebrow="Authenticator vault"
        title="One-time passwords"
        subtitle="Paste a secret to generate and save instantly. Edit Remember anytime to update the saved entry."
      />

      {/* Quick Inline Inputs + Live TOTP Display */}
      <div className="au-card" style={{ padding: '20px 22px' }}>
        <Stack gap="md">
          <SimpleGrid cols={{ base: 1, md: 2 }} spacing="md">
            <TextInput
              ref={secretInputRef}
              label="Secret"
              placeholder="Paste base32 secret or otpauth:// URI…"
              value={secretInput}
              error={secretError || undefined}
              onPaste={handleSecretPaste}
              onChange={(e) => handleSecretChange(e.currentTarget.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && secretInput.trim()) {
                  void saveSecretNow(
                    secretInput,
                    rememberSourceRef.current === 'user' ? rememberInput : undefined,
                  );
                }
              }}
              onBlur={() => {
                if (secretInput.trim() && parseSecretInput(secretInput) && !activeEntry) {
                  void saveSecretNow(
                    secretInput,
                    rememberSourceRef.current === 'user' ? rememberInput : undefined,
                  );
                }
              }}
              rightSection={
                secretInput ? (
                  <ActionIcon
                    size="sm"
                    variant="subtle"
                    color="gray"
                    aria-label="Clear secret"
                    onClick={() => {
                      setSecretInput('');
                      setRememberInput('');
                      setActiveId(null);
                      setSecretError('');
                      setSaveState('idle');
                      rememberSourceRef.current = 'user';
                      secretInputRef.current?.focus();
                    }}
                  >
                    <HugeiconsIcon icon={Cancel01Icon} size={14} />
                  </ActionIcon>
                ) : undefined
              }
              styles={{
                input: { fontFamily: '"JetBrains Mono", monospace' },
              }}
            />

            <TextInput
              label={
                <Group gap={6} display="inline-flex">
                  <span>Remember</span>
                  {saveState === 'saving' && (
                    <Text span size="xs" c="dimmed">
                      Saving…
                    </Text>
                  )}
                  {saveState === 'saved' && (
                    <Text span size="xs" c="teal" style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                      <HugeiconsIcon icon={CheckmarkCircle02Icon} size={12} />
                      Saved
                    </Text>
                  )}
                </Group>
              }
              placeholder="Note to remember (e.g. GitHub Prod, AWS Root)…"
              value={rememberInput}
              onChange={(e) => handleRememberChange(e.currentTarget.value)}
            />
          </SimpleGrid>

          {/* Active TOTP Live Display */}
          <div
            style={{
              background: 'var(--au-surface-2)',
              border: '1px solid var(--au-border)',
              borderRadius: 14,
              padding: '28px 24px',
            }}
          >
            {activeSecret ? (
              <Stack align="center" gap="sm">
                <Group justify="center" gap="xs" wrap="wrap">
                  <span className="au-icon-box au-icon-box-sm">
                    <HugeiconsIcon icon={LockPasswordIcon} size={15} />
                  </span>
                  {activeName ? (
                    <Text fw={700} size="md">
                      {activeName}
                    </Text>
                  ) : !activeRemember ? (
                    <Text fw={600} size="sm" c="dimmed">
                      Unnamed secret
                    </Text>
                  ) : null}
                  {activeRemember && (
                    <span className="au-status-pill brand">{activeRemember}</span>
                  )}
                </Group>

                <Group justify="center" align="center" gap="sm" wrap="nowrap" my={4}>
                  <Text
                    className="mono"
                    fz={{ base: 40, sm: 54 }}
                    fw={800}
                    lh={1}
                    style={{
                      letterSpacing: '0.14em',
                      color: 'var(--au-accent-hi)',
                      cursor: 'pointer',
                    }}
                    onClick={() => void handleCopyActive()}
                    title="Click to copy OTP"
                  >
                    {formatOTP(activeCode)}
                  </Text>
                  <Tooltip label="Copy OTP">
                    <ActionIcon
                      size="lg"
                      variant="light"
                      color="aurora"
                      radius="md"
                      aria-label="Copy OTP"
                      onClick={() => void handleCopyActive()}
                    >
                      <HugeiconsIcon icon={Copy01Icon} size={18} />
                    </ActionIcon>
                  </Tooltip>
                </Group>

                <div style={{ width: '100%', maxWidth: 360 }}>
                  <Progress value={pct} size="sm" radius="xl" color={low ? 'red' : 'aurora'} />
                </div>

                <Group justify="center" gap="sm" wrap="wrap" mt={2}>
                  <span className={`au-status-pill ${low ? 'danger' : 'ok'}`}>
                    {secLeft}s remaining
                  </span>
                  <Text size="xs" c="dimmed" className="mono">
                    {maskSecret(activeSecret)}
                  </Text>
                  {activeEntry && (
                    <Text size="xs" c="dimmed">
                      · {formatDate(activeEntry.updated_at)}
                    </Text>
                  )}
                </Group>
              </Stack>
            ) : (
              <Stack align="center" gap="xs" py="xs">
                <span className="au-icon-box">
                  <HugeiconsIcon icon={LockPasswordIcon} size={18} />
                </span>
                <Text fw={600} size="sm">
                  Ready to generate TOTP
                </Text>
                <Text size="xs" c="dimmed" ta="center">
                  Paste a secret into the input above, or click any saved card below to view and
                  copy its code.
                </Text>
                <span className={`au-status-pill ${low ? 'danger' : 'ok'}`} style={{ marginTop: 4 }}>
                  Cycle · {secLeft}s
                </span>
              </Stack>
            )}
          </div>
        </Stack>
      </div>

      {/* Saved Entries Grid */}
      <Stack gap="md">
        <Group justify="space-between" wrap="wrap" gap="sm">
          <Group gap="xs">
            <Text fw={700} size="sm">
              Saved authenticators
            </Text>
            <span className="au-status-pill brand">{entries.length}</span>
          </Group>
          <TextInput
            size="xs"
            placeholder="Filter by name or remember…"
            value={search}
            onChange={(e) => setSearch(e.currentTarget.value)}
            leftSection={<HugeiconsIcon icon={Search01Icon} size={14} />}
            style={{ minWidth: 220, maxWidth: 300 }}
          />
        </Group>

        {visibleEntries.length === 0 ? (
          <div className="au-card" style={{ padding: '32px 24px', textAlign: 'center' }}>
            <Text size="sm" c="dimmed">
              {entries.length
                ? 'No saved entries match your search.'
                : 'No saved TOTPs yet. Paste a secret above to add your first one automatically.'}
            </Text>
          </div>
        ) : (
          <SimpleGrid cols={{ base: 1, sm: 2, lg: 3 }} spacing="md">
            {visibleEntries.map((entry) => {
              const isSelected = activeEntry?.id === entry.id;
              const code = codes[String(entry.id)] || '------';
              return (
                <div
                  key={entry.id}
                  className="au-card"
                  role="button"
                  tabIndex={0}
                  style={{
                    padding: '16px 18px',
                    cursor: 'pointer',
                    borderColor: isSelected ? 'var(--au-accent)' : undefined,
                    background: isSelected ? 'var(--au-nav-active)' : undefined,
                    transition: 'border-color 0.16s ease, background 0.16s ease, transform 0.15s ease',
                  }}
                  onClick={() => void handleSelectItem(entry)}
                  onKeyDown={(ev) => {
                    if (ev.key === 'Enter' || ev.key === ' ') {
                      ev.preventDefault();
                      void handleSelectItem(entry);
                    }
                  }}
                >
                  <Group justify="space-between" align="flex-start" wrap="nowrap" mb="xs">
                    <Group gap="xs" wrap="nowrap" style={{ minWidth: 0, flex: 1 }}>
                      <span className="au-icon-box au-icon-box-sm">
                        <HugeiconsIcon icon={LockPasswordIcon} size={15} />
                      </span>
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <Text size="sm" fw={700} truncate>
                          {entry.name || entry.remember || '(unnamed)'}
                        </Text>
                        <Text size="xs" c="dimmed" className="mono" truncate>
                          {entry.name && entry.remember ? entry.remember : maskSecret(entry.secret)}
                        </Text>
                      </div>
                    </Group>

                    <Tooltip label="Delete">
                      <ActionIcon
                        size="sm"
                        variant="subtle"
                        color="red"
                        aria-label="Delete TOTP"
                        onClick={(ev) => {
                          ev.stopPropagation();
                          void handleDelete(entry);
                        }}
                      >
                        <HugeiconsIcon icon={Delete02Icon} size={15} />
                      </ActionIcon>
                    </Tooltip>
                  </Group>

                  <Text
                    className="mono"
                    fw={800}
                    fz={26}
                    style={{
                      letterSpacing: '0.1em',
                      color: 'var(--au-accent-hi)',
                    }}
                    mb="xs"
                  >
                    {formatOTP(code)}
                  </Text>

                  <Progress value={pct} size={3} radius="xl" color={low ? 'red' : 'aurora'} />

                  <Group justify="space-between" mt="xs">
                    <Text size="xs" c="dimmed" className="mono">
                      {maskSecret(entry.secret)}
                    </Text>
                    <Text size="xs" fw={700} className="mono" c={low ? 'red' : 'dimmed'}>
                      {secLeft}s
                    </Text>
                  </Group>
                </div>
              );
            })}
          </SimpleGrid>
        )}
      </Stack>
    </Stack>
  );
}
