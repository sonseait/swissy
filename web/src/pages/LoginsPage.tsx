import { useEffect, useMemo, useState } from 'react';
import {
  ActionIcon,
  Badge,
  Button,
  Group,
  Modal,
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
  Add01Icon,
  Copy01Icon,
  Delete02Icon,
  Key01Icon,
  Search01Icon,
  ShuffleIcon,
  SparklesIcon,
  ViewIcon,
  ViewOffIcon,
} from '@hugeicons/core-free-icons';
import { PageHeader } from '@/components/PageHeader';
import {
  api,
  copyText,
  type DomainEntry,
  type LoginEntry,
  type MailboxEntry,
} from '@/lib/api';
import { generatePassword, randomLocalPart } from '@/lib/random';
import { formatOTP, generateTOTP, totpSecondsLeft, totpStep } from '@/lib/totp';

export function LoginsPage() {
  const [entries, setEntries] = useState<LoginEntry[]>([]);
  const [revealed, setRevealed] = useState<Set<string>>(() => new Set());
  const [codes, setCodes] = useState<Record<string, string>>({});
  const [secLeft, setSecLeft] = useState(() => totpSecondsLeft());
  const [search, setSearch] = useState('');
  const [addOpen, setAddOpen] = useState(false);

  const [typeVal, setTypeVal] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [totpSecret, setTotpSecret] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    api<LoginEntry[]>('/api/logins')
      .then(setEntries)
      .catch((err) => notifications.show({ color: 'red', message: err.message }));
  }, []);

  useEffect(() => {
    let lastStep = -1;
    const recompute = async (force = false) => {
      const now = Date.now();
      setSecLeft(totpSecondsLeft(now));
      const step = totpStep(now);
      if (!force && step === lastStep) return;
      lastStep = step;
      const next: Record<string, string> = {};
      await Promise.all(
        entries
          .filter((e) => e.totp_secret)
          .map(async (e) => {
            try {
              next[e.public_id] = await generateTOTP(e.totp_secret, now);
            } catch {
              next[e.public_id] = '------';
            }
          }),
      );
      setCodes(next);
    };
    void recompute(true);
    const id = window.setInterval(() => void recompute(false), 1000);
    return () => clearInterval(id);
  }, [entries]);

  const typeSuggestions = useMemo(() => {
    const seen = new Set<string>();
    const out: string[] = [];
    for (const e of entries) {
      const t = (e.type || '').trim();
      if (t && !seen.has(t)) {
        seen.add(t);
        out.push(t);
      }
    }
    return out.slice(0, 10);
  }, [entries]);

  const handleSave = async () => {
    if (!username.trim()) {
      notifications.show({ color: 'red', message: 'Username is required' });
      return;
    }
    setSaving(true);
    try {
      const list = await api<LoginEntry[]>('/api/logins', {
        method: 'POST',
        body: JSON.stringify({
          type: typeVal.trim(),
          username: username.trim(),
          password,
          totp_secret: totpSecret.trim(),
        }),
      });
      setEntries(list);
      setTypeVal('');
      setUsername('');
      setPassword('');
      setTotpSecret('');
      setAddOpen(false);
      notifications.show({ message: 'Login saved' });
    } catch (err) {
      notifications.show({ color: 'red', message: (err as Error).message });
    } finally {
      setSaving(false);
    }
  };

  const handleRandomMailbox = async () => {
    try {
      const domains = await api<DomainEntry[]>('/api/domains');
      if (!domains.length) {
        notifications.show({ color: 'orange', message: 'Register a mail domain first' });
        return;
      }
      const local = randomLocalPart();
      const domain = domains[Math.floor(Math.random() * domains.length)].name;
      const mb = await api<MailboxEntry>('/api/mailboxes', {
        method: 'POST',
        body: JSON.stringify({ local, domain }),
      });
      const addr = mb?.addr || `${local}@${domain}`;
      setUsername(addr);
      notifications.show({ message: `Created mailbox ${addr}` });
    } catch (err) {
      notifications.show({ color: 'red', message: (err as Error).message });
    }
  };

  const handleDelete = async (e: LoginEntry) => {
    if (!window.confirm(`Delete login "${e.username}"?`)) return;
    try {
      await api(`/api/logins/${e.public_id}`, { method: 'DELETE' });
      setEntries((prev) => prev.filter((x) => x.public_id !== e.public_id));
      notifications.show({ message: 'Login deleted' });
    } catch (err) {
      notifications.show({ color: 'red', message: (err as Error).message });
    }
  };

  const q = search.trim().toLowerCase();
  const visible = entries.filter(
    (e) =>
      !q ||
      e.username.toLowerCase().includes(q) ||
      (e.type || '').toLowerCase().includes(q),
  );
  const pct = (secLeft / 30) * 100;
  const low = secLeft <= 5;

  return (
    <Stack gap="lg">
      <PageHeader
        eyebrow="Credential store"
        title="Saved logins"
        subtitle="Store usernames, passwords, and linked TOTP authenticators with one-click copy."
        right={
          <Button
            leftSection={<HugeiconsIcon icon={Add01Icon} size={16} />}
            onClick={() => setAddOpen(true)}
          >
            Add login
          </Button>
        }
      />

      <div className="au-card" style={{ padding: '14px 18px' }}>
        <Group justify="space-between" wrap="wrap" gap="sm">
          <TextInput
            placeholder="Filter by username or service type…"
            value={search}
            onChange={(e) => setSearch(e.currentTarget.value)}
            leftSection={<HugeiconsIcon icon={Search01Icon} size={15} />}
            style={{ flex: 1, minWidth: 220, maxWidth: 360 }}
          />
          <span className="au-status-pill brand">{entries.length} credentials</span>
        </Group>
      </div>

      {visible.length === 0 ? (
        <div className="au-card" style={{ padding: '36px 24px', textAlign: 'center' }}>
          <Text c="dimmed" size="sm">
            {entries.length ? 'No logins match your filter.' : 'No saved logins yet.'}
          </Text>
        </div>
      ) : (
        <SimpleGrid cols={{ base: 1, sm: 2, lg: 3 }} spacing="md">
          {visible.map((entry) => {
            const isShown = revealed.has(entry.public_id);
            const otpCode = codes[entry.public_id] || '------';
            return (
              <div key={entry.public_id} className="au-card" style={{ padding: '18px 20px' }}>
                <Group justify="space-between" mb="sm">
                  <Group gap="xs">
                    <span className="au-icon-box au-icon-box-sm">
                      <HugeiconsIcon icon={Key01Icon} size={15} />
                    </span>
                    <span className="au-status-pill brand">{entry.type || 'Account'}</span>
                  </Group>
                  <Tooltip label="Delete">
                    <ActionIcon
                      variant="subtle"
                      color="red"
                      size="sm"
                      aria-label="Delete login"
                      onClick={() => void handleDelete(entry)}
                    >
                      <HugeiconsIcon icon={Delete02Icon} size={15} />
                    </ActionIcon>
                  </Tooltip>
                </Group>

                <Stack gap="xs">
                  <Group justify="space-between" wrap="nowrap" gap="xs">
                    <Text size="xs" c="dimmed" fw={700} w={42}>
                      USER
                    </Text>
                    <Text size="sm" className="mono" truncate style={{ flex: 1 }}>
                      {entry.username}
                    </Text>
                    <ActionIcon
                      variant="subtle"
                      size="sm"
                      aria-label="Copy username"
                      onClick={async () => {
                        await copyText(entry.username);
                        notifications.show({ message: 'Copied username' });
                      }}
                    >
                      <HugeiconsIcon icon={Copy01Icon} size={14} />
                    </ActionIcon>
                  </Group>

                  {entry.password && (
                    <Group justify="space-between" wrap="nowrap" gap="xs">
                      <Text size="xs" c="dimmed" fw={700} w={42}>
                        PASS
                      </Text>
                      <Text
                        size="sm"
                        className="mono"
                        truncate
                        style={{
                          flex: 1,
                          filter: isShown ? 'none' : 'blur(5px)',
                          transition: 'filter 0.16s ease',
                        }}
                      >
                        {entry.password}
                      </Text>
                      <ActionIcon
                        variant="subtle"
                        size="sm"
                        aria-label="Toggle password visibility"
                        onClick={() =>
                          setRevealed((prev) => {
                            const next = new Set(prev);
                            if (next.has(entry.public_id)) next.delete(entry.public_id);
                            else next.add(entry.public_id);
                            return next;
                          })
                        }
                      >
                        <HugeiconsIcon icon={isShown ? ViewOffIcon : ViewIcon} size={14} />
                      </ActionIcon>
                      <ActionIcon
                        variant="subtle"
                        size="sm"
                        aria-label="Copy password"
                        onClick={async () => {
                          await copyText(entry.password);
                          notifications.show({ message: 'Copied password' });
                        }}
                      >
                        <HugeiconsIcon icon={Copy01Icon} size={14} />
                      </ActionIcon>
                    </Group>
                  )}

                  {entry.totp_secret && (
                    <>
                      <Group justify="space-between" wrap="nowrap" gap="xs">
                        <Text size="xs" c="dimmed" fw={700} w={42}>
                          OTP
                        </Text>
                        <Text
                          size="sm"
                          fw={700}
                          className="mono"
                          style={{ flex: 1, color: 'var(--au-accent-hi)' }}
                        >
                          {formatOTP(otpCode)}
                        </Text>
                        <Text size="xs" className="mono" c={low ? 'red' : 'dimmed'}>
                          {secLeft}s
                        </Text>
                        <ActionIcon
                          variant="subtle"
                          size="sm"
                          aria-label="Copy OTP"
                          onClick={async () => {
                            const fresh = await generateTOTP(entry.totp_secret);
                            await copyText(fresh);
                            notifications.show({ message: `Copied OTP ${fresh}` });
                          }}
                        >
                          <HugeiconsIcon icon={Copy01Icon} size={14} />
                        </ActionIcon>
                      </Group>
                      <Progress value={pct} size={3} radius="xl" color={low ? 'red' : 'aurora'} />
                    </>
                  )}
                </Stack>
              </div>
            );
          })}
        </SimpleGrid>
      )}

      <Modal opened={addOpen} onClose={() => setAddOpen(false)} title="Add login credential">
        <Stack gap="sm">
          <TextInput
            label="Service / Type"
            placeholder="github, aws, gmail…"
            value={typeVal}
            onChange={(e) => setTypeVal(e.currentTarget.value)}
          />
          {typeSuggestions.length > 0 && (
            <Group gap={6}>
              {typeSuggestions.map((t) => (
                <Badge
                  key={t}
                  variant="light"
                  style={{ cursor: 'pointer' }}
                  onClick={() => setTypeVal(t)}
                >
                  {t}
                </Badge>
              ))}
            </Group>
          )}
          <Group align="flex-end" gap="xs">
            <TextInput
              label="Username"
              placeholder="me@example.com"
              required
              style={{ flex: 1 }}
              value={username}
              onChange={(e) => setUsername(e.currentTarget.value)}
            />
            <Tooltip label="Create random temporary mailbox">
              <Button
                variant="default"
                onClick={() => void handleRandomMailbox()}
                leftSection={<HugeiconsIcon icon={ShuffleIcon} size={15} />}
              >
                Random
              </Button>
            </Tooltip>
          </Group>
          <Group align="flex-end" gap="xs">
            <TextInput
              label="Password"
              placeholder="(optional)"
              style={{ flex: 1 }}
              className="mono"
              value={password}
              onChange={(e) => setPassword(e.currentTarget.value)}
            />
            <Button
              variant="default"
              leftSection={<HugeiconsIcon icon={SparklesIcon} size={15} />}
              onClick={() => setPassword(generatePassword(20))}
            >
              Generate
            </Button>
          </Group>
          <TextInput
            label="TOTP secret or otpauth:// URI"
            placeholder="(optional)"
            className="mono"
            value={totpSecret}
            onChange={(e) => setTotpSecret(e.currentTarget.value)}
          />
          <Group justify="flex-end" mt="sm">
            <Button variant="default" onClick={() => setAddOpen(false)}>
              Cancel
            </Button>
            <Button loading={saving} onClick={() => void handleSave()}>
              Save login
            </Button>
          </Group>
        </Stack>
      </Modal>
    </Stack>
  );
}
