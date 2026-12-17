import { useEffect, useState } from 'react';
import {
  ActionIcon,
  Box,
  Button,
  Group,
  Modal,
  Select,
  Stack,
  Tabs,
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
  Mail01Icon,
  ShuffleIcon,
} from '@hugeicons/core-free-icons';
import { PageHeader } from '@/components/PageHeader';
import {
  api,
  copyText,
  formatDate,
  type DomainEntry,
  type MailboxEntry,
  type MailEntry,
} from '@/lib/api';
import { parseEml, wrapEmailHtml, type ParsedEmail } from '@/lib/eml';
import { recentAll, recentDelete, recentPut, type RecentMailbox } from '@/lib/idb';
import { parseMailboxAddress, randomLocalPart } from '@/lib/random';
import { navigateTo } from '@/routes';

interface MailsPageProps {
  idOrAddr: string;
}

export function MailsPage({ idOrAddr }: MailsPageProps) {
  const [domains, setDomains] = useState<DomainEntry[]>([]);
  const [recents, setRecents] = useState<RecentMailbox[]>([]);
  const [localPart, setLocalPart] = useState('');
  const [domain, setDomain] = useState('');
  const [activeAddr, setActiveAddr] = useState('');
  const [mails, setMails] = useState<MailEntry[]>([]);
  const [selectedMail, setSelectedMail] = useState<MailEntry | null>(null);
  const [rawMail, setRawMail] = useState('');
  const [parsedMail, setParsedMail] = useState<ParsedEmail | null>(null);
  const [mailLoading, setMailLoading] = useState(false);
  const [sseState, setSseState] = useState<'idle' | 'connecting' | 'online' | 'offline'>('idle');
  const [addDomainOpen, setAddDomainOpen] = useState(false);
  const [newDomain, setNewDomain] = useState('');

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const [doms, recs] = await Promise.all([api<DomainEntry[]>('/api/domains'), recentAll()]);
        if (!alive) return;
        setDomains(doms);
        setRecents(recs);

        let resolvedAddr = '';
        if (idOrAddr) {
          const hit = recs.find((r) => r.id && r.id === idOrAddr);
          if (hit) resolvedAddr = hit.addr;
          else if (idOrAddr.includes('@') || idOrAddr.includes('%40')) {
            resolvedAddr = decodeURIComponent(idOrAddr);
          } else {
            try {
              const mb = await api<MailboxEntry>(
                `/api/mailboxes/by-id/${encodeURIComponent(idOrAddr)}`,
              );
              if (mb?.addr) {
                resolvedAddr = mb.addr;
                await recentPut(mb.addr, mb.public_id);
                if (alive) setRecents(await recentAll());
              }
            } catch {
              // ignore unknown id
            }
          }
        }
        if (resolvedAddr) {
          const [l, d] = resolvedAddr.split('@');
          setLocalPart(l || '');
          setDomain(d || doms[0]?.name || '');
          setActiveAddr(resolvedAddr);
        } else {
          setDomain((prev) => prev || doms[0]?.name || '');
          setActiveAddr('');
          setMails([]);
          setSelectedMail(null);
        }
      } catch (err) {
        notifications.show({ color: 'red', message: (err as Error).message });
      }
    })();
    return () => {
      alive = false;
    };
  }, [idOrAddr]);

  useEffect(() => {
    if (!activeAddr) {
      setSseState('idle');
      return;
    }
    let alive = true;
    const loadInbox = async () => {
      try {
        const list = await api<MailEntry[]>(`/api/mailboxes/${encodeURIComponent(activeAddr)}`);
        if (alive) setMails(list);
      } catch (err) {
        if (alive) notifications.show({ color: 'red', message: (err as Error).message });
      }
    };
    void loadInbox();

    setSseState('connecting');
    const es = new EventSource(`/api/mail/stream?addr=${encodeURIComponent(activeAddr)}`);
    es.onopen = () => alive && setSseState('online');
    es.onmessage = () => {
      if (!alive) return;
      void loadInbox();
      notifications.show({ message: 'New email received' });
    };
    es.onerror = () => alive && setSseState('offline');
    return () => {
      alive = false;
      es.close();
    };
  }, [activeAddr]);

  const openMailbox = async (l: string, d: string) => {
    const cleanLocal = l.trim().toLowerCase();
    const cleanDom = d.trim().toLowerCase();
    if (!cleanLocal || !cleanDom) {
      notifications.show({ color: 'orange', message: 'Enter local part and select a domain' });
      return;
    }
    try {
      const res = await api<MailboxEntry>('/api/mailboxes', {
        method: 'POST',
        body: JSON.stringify({ local: cleanLocal, domain: cleanDom }),
      });
      const addr = res?.addr || `${cleanLocal}@${cleanDom}`;
      const pid = res?.public_id || '';
      await recentPut(addr, pid);
      setRecents(await recentAll());
      navigateTo('mails', pid || encodeURIComponent(addr));
    } catch (err) {
      notifications.show({ color: 'red', message: (err as Error).message });
    }
  };

  const handleRandom = () => {
    if (!domains.length) {
      notifications.show({ color: 'orange', message: 'Add a domain first' });
      return;
    }
    const d = domains[Math.floor(Math.random() * domains.length)].name;
    void openMailbox(randomLocalPart(), d);
  };

  const handleSelectMail = async (m: MailEntry) => {
    setSelectedMail(m);
    setMailLoading(true);
    setRawMail('');
    setParsedMail(null);
    try {
      const res = await fetch(`/api/mail/${m.id}`);
      const raw = await res.text();
      setRawMail(raw);
      setParsedMail(parseEml(raw));
    } catch (err) {
      setRawMail(`Error: ${(err as Error).message}`);
    } finally {
      setMailLoading(false);
    }
  };

  const handleAddDomain = async () => {
    const clean = newDomain.trim().toLowerCase();
    if (!clean) return;
    try {
      await api('/api/domains', { method: 'POST', body: JSON.stringify({ name: clean }) });
      const doms = await api<DomainEntry[]>('/api/domains');
      setDomains(doms);
      setDomain(clean);
      setNewDomain('');
      setAddDomainOpen(false);
      notifications.show({ message: `Domain ${clean} added` });
    } catch (err) {
      notifications.show({ color: 'red', message: (err as Error).message });
    }
  };

  const defaultTab = parsedMail?.html ? 'html' : parsedMail?.text ? 'text' : 'raw';

  return (
    <Stack gap="md">
      <PageHeader
        eyebrow="SMTP test inbox"
        title="Temporary mails"
        subtitle="Create disposable mailboxes on your configured domains and inspect inbound SMTP messages live."
        right={
          <Button
            variant="default"
            leftSection={<HugeiconsIcon icon={Add01Icon} size={15} />}
            onClick={() => setAddDomainOpen(true)}
          >
            Add domain
          </Button>
        }
      />

      <div className="au-card" style={{ padding: '16px 18px' }}>
        <Group gap="sm" align="flex-end" wrap="wrap">
          <TextInput
            label="Mailbox local-part"
            placeholder="swift.otter123"
            className="mono"
            style={{ flex: 1, minWidth: 180 }}
            value={localPart}
            onChange={(e) => {
              const val = e.currentTarget.value;
              const parsed = parseMailboxAddress(val);
              if (parsed) {
                setLocalPart(parsed.local);
                if (domains.some((d) => d.name === parsed.domain)) setDomain(parsed.domain);
              } else {
                setLocalPart(val);
              }
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void openMailbox(localPart, domain);
            }}
          />
          <Select
            label="Domain"
            placeholder="Select domain"
            data={domains.map((d) => ({ value: d.name, label: `@${d.name}` }))}
            value={domain || null}
            onChange={(v) => setDomain(v || '')}
            style={{ minWidth: 200 }}
          />
          <Button onClick={() => void openMailbox(localPart, domain)}>Open mailbox</Button>
          <Button
            variant="default"
            leftSection={<HugeiconsIcon icon={ShuffleIcon} size={15} />}
            onClick={handleRandom}
          >
            Random
          </Button>
        </Group>

        {activeAddr && (
          <Group justify="space-between" mt="sm" pt="sm" style={{ borderTop: '1px solid var(--au-border)' }}>
            <Group gap="xs">
              <Text size="xs" c="dimmed">
                Active mailbox:
              </Text>
              <Text size="sm" fw={700} className="mono" style={{ color: 'var(--au-accent-hi)' }}>
                {activeAddr}
              </Text>
              <Tooltip label="Copy email address">
                <ActionIcon
                  variant="subtle"
                  size="sm"
                  aria-label="Copy mailbox address"
                  onClick={async () => {
                    await copyText(activeAddr);
                    notifications.show({ message: `Copied ${activeAddr}` });
                  }}
                >
                  <HugeiconsIcon icon={Copy01Icon} size={14} />
                </ActionIcon>
              </Tooltip>
            </Group>
            <span
              className={`au-status-pill ${
                sseState === 'online' ? 'ok' : sseState === 'offline' ? 'danger' : 'warn'
              }`}
            >
              Stream · {sseState}
            </span>
          </Group>
        )}
      </div>

      <Box
        style={{
          display: 'grid',
          gridTemplateColumns: 'minmax(240px, 280px) minmax(260px, 320px) minmax(0, 1fr)',
          gap: 14,
          minHeight: 460,
        }}
      >
        {/* Recent mailboxes */}
        <div className="au-card" style={{ overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
          <Group gap="xs" p="sm" px="md" style={{ borderBottom: '1px solid var(--au-border)' }}>
            <Text size="xs" fw={700} tt="uppercase" c="dimmed" style={{ letterSpacing: '0.1em' }}>
              Recent mailboxes
            </Text>
          </Group>
          <div style={{ flex: 1, overflowY: 'auto' }}>
            {recents.length === 0 ? (
              <Text size="xs" c="dimmed" p="md">
                No recent mailboxes yet.
              </Text>
            ) : (
              recents.map((r) => (
                <div
                  key={r.addr}
                  className="au-list-row clickable"
                  style={{
                    padding: '10px 12px',
                    background: r.addr === activeAddr ? 'var(--au-nav-active)' : undefined,
                  }}
                  onClick={() => navigateTo('mails', r.id || encodeURIComponent(r.addr))}
                >
                  <Text size="xs" fw={600} className="mono" truncate style={{ flex: 1 }}>
                    {r.addr}
                  </Text>
                  <ActionIcon
                    variant="subtle"
                    color="red"
                    size="xs"
                    aria-label="Remove from recent"
                    onClick={async (e) => {
                      e.stopPropagation();
                      await recentDelete(r.addr);
                      setRecents(await recentAll());
                    }}
                  >
                    <HugeiconsIcon icon={Delete02Icon} size={13} />
                  </ActionIcon>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Inbox message list */}
        <div className="au-card" style={{ overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
          <Group justify="space-between" p="sm" px="md" style={{ borderBottom: '1px solid var(--au-border)' }}>
            <Text size="xs" fw={700} tt="uppercase" c="dimmed" style={{ letterSpacing: '0.1em' }}>
              Messages ({mails.length})
            </Text>
          </Group>
          <div style={{ flex: 1, overflowY: 'auto' }}>
            {!activeAddr ? (
              <Text size="xs" c="dimmed" p="md">
                Open a mailbox to view incoming mail.
              </Text>
            ) : mails.length === 0 ? (
              <Text size="xs" c="dimmed" p="md">
                No mail yet. Waiting for incoming SMTP…
              </Text>
            ) : (
              mails.map((m) => (
                <div
                  key={m.id}
                  className="au-list-row clickable"
                  style={{
                    flexDirection: 'column',
                    alignItems: 'stretch',
                    gap: 4,
                    padding: '11px 14px',
                    background: selectedMail?.id === m.id ? 'var(--au-nav-active)' : undefined,
                  }}
                  onClick={() => void handleSelectMail(m)}
                >
                  <Group justify="space-between" wrap="nowrap" gap="xs">
                    <Text size="xs" fw={700} truncate>
                      {m.sender}
                    </Text>
                    <Text size="xs" c="dimmed" style={{ flexShrink: 0 }}>
                      {formatDate(m.received_at)}
                    </Text>
                  </Group>
                  <Text size="xs" c="dimmed" truncate>
                    {m.subject || '(no subject)'}
                  </Text>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Email preview */}
        <div className="au-card" style={{ overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
          {!selectedMail ? (
            <Stack align="center" justify="center" style={{ flex: 1 }} p="xl" gap="xs">
              <span className="au-icon-box">
                <HugeiconsIcon icon={Mail01Icon} size={18} />
              </span>
              <Text size="sm" c="dimmed">
                Select a message to inspect its content.
              </Text>
            </Stack>
          ) : (
            <>
              <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--au-border)' }}>
                <Text fw={700} size="md">
                  {selectedMail.subject || '(no subject)'}
                </Text>
                <Group gap="md" mt={6}>
                  <Text size="xs" c="dimmed">
                    From: <span className="mono">{selectedMail.sender}</span>
                  </Text>
                  <Text size="xs" c="dimmed">
                    {formatDate(selectedMail.received_at)}
                  </Text>
                </Group>
              </div>
              <div style={{ flex: 1, padding: 16, overflow: 'auto' }}>
                {mailLoading ? (
                  <Text size="sm" c="dimmed">
                    Loading message…
                  </Text>
                ) : (
                  <Tabs defaultValue={defaultTab} key={`${selectedMail.id}-${defaultTab}`}>
                    <Tabs.List mb="sm">
                      {parsedMail?.html && <Tabs.Tab value="html">HTML</Tabs.Tab>}
                      {parsedMail?.text && <Tabs.Tab value="text">Text</Tabs.Tab>}
                      <Tabs.Tab value="raw">Raw</Tabs.Tab>
                    </Tabs.List>
                    {parsedMail?.html && (
                      <Tabs.Panel value="html">
                        <iframe
                          title="Email HTML preview"
                          sandbox=""
                          srcDoc={wrapEmailHtml(parsedMail.html)}
                          style={{
                            width: '100%',
                            minHeight: 340,
                            border: '1px solid var(--au-border)',
                            borderRadius: 10,
                            background: '#fff',
                          }}
                        />
                      </Tabs.Panel>
                    )}
                    {parsedMail?.text && (
                      <Tabs.Panel value="text">
                        <pre className="au-code-block" style={{ whiteSpace: 'pre-wrap' }}>
                          {parsedMail.text}
                        </pre>
                      </Tabs.Panel>
                    )}
                    <Tabs.Panel value="raw">
                      <pre className="au-code-block" style={{ whiteSpace: 'pre-wrap' }}>
                        {rawMail}
                      </pre>
                    </Tabs.Panel>
                  </Tabs>
                )}
              </div>
            </>
          )}
        </div>
      </Box>

      <Modal opened={addDomainOpen} onClose={() => setAddDomainOpen(false)} title="Add mail domain">
        <Stack gap="sm">
          <TextInput
            label="Domain name"
            placeholder="mail.example.com"
            value={newDomain}
            onChange={(e) => setNewDomain(e.currentTarget.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void handleAddDomain();
            }}
          />
          <Text size="xs" c="dimmed">
            Point an MX record for this domain to your Swissy SMTP hostname on port 25 to receive
            inbound mail.
          </Text>
          <Group justify="flex-end" mt="xs">
            <Button variant="default" onClick={() => setAddDomainOpen(false)}>
              Cancel
            </Button>
            <Button onClick={() => void handleAddDomain()}>Add domain</Button>
          </Group>
        </Stack>
      </Modal>
    </Stack>
  );
}
