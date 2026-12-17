import { useEffect, useState } from 'react';
import {
  ActionIcon,
  Box,
  Button,
  Group,
  Modal,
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
  ShuffleIcon,
  WebhookIcon,
} from '@hugeicons/core-free-icons';
import { PageHeader } from '@/components/PageHeader';
import { api, copyText, formatDate, type WebhookEntry, type WebhookEvent } from '@/lib/api';
import { randomSlug } from '@/lib/random';
import { navigateTo } from '@/routes';

interface WebhooksPageProps {
  publicId: string;
}

export function WebhooksPage({ publicId }: WebhooksPageProps) {
  const [hooks, setHooks] = useState<WebhookEntry[]>([]);
  const [events, setEvents] = useState<WebhookEvent[]>([]);
  const [selectedEvent, setSelectedEvent] = useState<WebhookEvent | null>(null);
  const [streamState, setStreamState] = useState<'idle' | 'connecting' | 'online' | 'offline'>(
    'idle',
  );
  const [createOpen, setCreateOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [creating, setCreating] = useState(false);

  const loadHooks = async () => {
    try {
      const list = await api<WebhookEntry[]>('/api/webhooks');
      setHooks(list);
    } catch {
      setHooks([]);
    }
  };

  useEffect(() => {
    void loadHooks();
  }, []);

  useEffect(() => {
    if (!publicId) {
      setEvents([]);
      setSelectedEvent(null);
      setStreamState('idle');
      return;
    }
    let alive = true;
    const loadEvents = async () => {
      try {
        const list = await api<WebhookEvent[]>(`/api/webhooks/${encodeURIComponent(publicId)}`);
        if (alive) setEvents(list);
      } catch {
        if (alive) setEvents([]);
      }
    };
    void loadEvents();

    setStreamState('connecting');
    const es = new EventSource(`/api/webhooks/${encodeURIComponent(publicId)}/stream`);
    es.onopen = () => alive && setStreamState('online');
    es.onmessage = () => {
      if (!alive) return;
      void loadEvents();
      notifications.show({ message: 'Webhook request captured' });
    };
    es.onerror = () => alive && setStreamState('offline');
    return () => {
      alive = false;
      es.close();
    };
  }, [publicId]);

  const handleCreate = async () => {
    setCreating(true);
    try {
      const created = await api<WebhookEntry>('/api/webhooks', {
        method: 'POST',
        body: JSON.stringify({ name: newName.trim() }),
      });
      setNewName('');
      setCreateOpen(false);
      await loadHooks();
      notifications.show({ message: 'Webhook endpoint created' });
      navigateTo('webhooks', created.public_id);
    } catch (err) {
      notifications.show({ color: 'red', message: (err as Error).message });
    } finally {
      setCreating(false);
    }
  };

  const handleDeleteHook = async (h: WebhookEntry) => {
    if (!window.confirm(`Delete hook "${h.name || h.public_id}" and all captured events?`)) return;
    try {
      await api(`/api/webhooks/${encodeURIComponent(h.public_id)}`, { method: 'DELETE' });
      await loadHooks();
      if (publicId === h.public_id) navigateTo('webhooks');
      notifications.show({ message: 'Webhook deleted' });
    } catch (err) {
      notifications.show({ color: 'red', message: (err as Error).message });
    }
  };

  const handleClearEvents = async () => {
    if (!publicId || !window.confirm('Clear all captured requests?')) return;
    try {
      await api(`/api/webhooks/${encodeURIComponent(publicId)}/events`, { method: 'DELETE' });
      setEvents([]);
      setSelectedEvent(null);
      notifications.show({ message: 'Cleared events' });
    } catch (err) {
      notifications.show({ color: 'red', message: (err as Error).message });
    }
  };

  const endpoint = publicId ? `${window.location.origin}/hook/${publicId}` : '';

  let parsedHeaders: Record<string, unknown> = {};
  let prettyBody = selectedEvent?.body || '';
  if (selectedEvent) {
    try {
      parsedHeaders = JSON.parse(selectedEvent.headers || '{}');
    } catch {
      parsedHeaders = {};
    }
    if ((selectedEvent.content_type || '').includes('json')) {
      try {
        prettyBody = JSON.stringify(JSON.parse(selectedEvent.body), null, 2);
      } catch {
        // leave as raw
      }
    }
  }

  return (
    <Stack gap="md">
      <PageHeader
        eyebrow="HTTP request inspector"
        title="Webhooks"
        subtitle="Capture incoming requests at unique /hook endpoints and inspect headers, queries, and bodies live."
        right={
          <Button
            leftSection={<HugeiconsIcon icon={Add01Icon} size={16} />}
            onClick={() => setCreateOpen(true)}
          >
            New webhook
          </Button>
        }
      />

      {publicId && (
        <div className="au-card" style={{ padding: '14px 18px' }}>
          <Group justify="space-between" wrap="wrap" gap="sm">
            <Group gap="sm" style={{ flex: 1, minWidth: 240 }}>
              <Text size="xs" fw={700} tt="uppercase" c="dimmed">
                Endpoint
              </Text>
              <TextInput
                readOnly
                value={endpoint}
                className="mono"
                size="xs"
                style={{ flex: 1, maxWidth: 460 }}
              />
              <Button
                size="xs"
                variant="default"
                leftSection={<HugeiconsIcon icon={Copy01Icon} size={14} />}
                onClick={async () => {
                  await copyText(endpoint);
                  notifications.show({ message: 'Copied endpoint URL' });
                }}
              >
                Copy
              </Button>
            </Group>
            <Group gap="xs">
              <span
                className={`au-status-pill ${
                  streamState === 'online' ? 'ok' : streamState === 'offline' ? 'danger' : 'warn'
                }`}
              >
                Stream · {streamState}
              </span>
              <Button size="xs" variant="default" onClick={() => void handleClearEvents()}>
                Clear events
              </Button>
            </Group>
          </Group>
        </div>
      )}

      <Box
        style={{
          display: 'grid',
          gridTemplateColumns: 'minmax(210px, 250px) minmax(260px, 320px) minmax(0, 1fr)',
          gap: 14,
          minHeight: 480,
        }}
      >
        {/* Hooks list */}
        <div className="au-card" style={{ overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
          <Group p="sm" px="md" style={{ borderBottom: '1px solid var(--au-border)' }}>
            <Text size="xs" fw={700} tt="uppercase" c="dimmed" style={{ letterSpacing: '0.1em' }}>
              Hooks ({hooks.length})
            </Text>
          </Group>
          <div style={{ flex: 1, overflowY: 'auto' }}>
            {hooks.length === 0 ? (
              <Text size="xs" c="dimmed" p="md">
                No hooks created yet.
              </Text>
            ) : (
              hooks.map((h) => (
                <div
                  key={h.public_id}
                  className="au-list-row clickable"
                  style={{
                    padding: '10px 12px',
                    background: h.public_id === publicId ? 'var(--au-nav-active)' : undefined,
                  }}
                  onClick={() => navigateTo('webhooks', h.public_id)}
                >
                  <Text size="xs" fw={600} truncate style={{ flex: 1 }}>
                    {h.name || h.public_id}
                  </Text>
                  <Tooltip label="Delete hook">
                    <ActionIcon
                      size="xs"
                      variant="subtle"
                      color="red"
                      aria-label="Delete hook"
                      onClick={(e) => {
                        e.stopPropagation();
                        void handleDeleteHook(h);
                      }}
                    >
                      <HugeiconsIcon icon={Delete02Icon} size={13} />
                    </ActionIcon>
                  </Tooltip>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Captured requests */}
        <div className="au-card" style={{ overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
          <Group p="sm" px="md" style={{ borderBottom: '1px solid var(--au-border)' }}>
            <Text size="xs" fw={700} tt="uppercase" c="dimmed" style={{ letterSpacing: '0.1em' }}>
              Requests ({events.length})
            </Text>
          </Group>
          <div style={{ flex: 1, overflowY: 'auto' }}>
            {!publicId ? (
              <Text size="xs" c="dimmed" p="md">
                Pick a hook or create a new one.
              </Text>
            ) : events.length === 0 ? (
              <Text size="xs" c="dimmed" p="md">
                Waiting for HTTP requests…
              </Text>
            ) : (
              events.map((ev) => (
                <div
                  key={ev.id}
                  className="au-list-row clickable"
                  style={{
                    flexDirection: 'column',
                    alignItems: 'stretch',
                    gap: 4,
                    padding: '10px 14px',
                    background: selectedEvent?.id === ev.id ? 'var(--au-nav-active)' : undefined,
                  }}
                  onClick={() => setSelectedEvent(ev)}
                >
                  <Group justify="space-between" wrap="nowrap" gap="xs">
                    <Group gap={6} wrap="nowrap" style={{ minWidth: 0 }}>
                      <span
                        className={`au-status-pill ${
                          ev.method === 'DELETE'
                            ? 'danger'
                            : ev.method === 'GET'
                              ? 'ok'
                              : 'brand'
                        }`}
                      >
                        {ev.method}
                      </span>
                      <Text size="xs" fw={600} className="mono" truncate>
                        {ev.path || '/'}
                      </Text>
                    </Group>
                    <Text size="xs" c="dimmed" style={{ flexShrink: 0 }}>
                      {ev.size} B
                    </Text>
                  </Group>
                  <Text size="xs" c="dimmed" truncate>
                    {formatDate(ev.received_at)}
                    {ev.query ? ` · ?${ev.query}` : ''}
                  </Text>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Event inspector */}
        <div className="au-card" style={{ overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
          {!selectedEvent ? (
            <Stack align="center" justify="center" style={{ flex: 1 }} p="xl" gap="xs">
              <span className="au-icon-box">
                <HugeiconsIcon icon={WebhookIcon} size={18} />
              </span>
              <Text size="sm" c="dimmed">
                Select a captured request to inspect body &amp; headers.
              </Text>
            </Stack>
          ) : (
            <>
              <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--au-border)' }}>
                <Group gap="xs" wrap="wrap">
                  <span className="au-status-pill brand">{selectedEvent.method}</span>
                  <Text fw={700} size="sm" className="mono">
                    {selectedEvent.path || '/'}
                    {selectedEvent.query ? `?${selectedEvent.query}` : ''}
                  </Text>
                </Group>
                <Group gap="md" mt={6}>
                  <Text size="xs" c="dimmed">
                    From: <span className="mono">{selectedEvent.remote_addr}</span>
                  </Text>
                  <Text size="xs" c="dimmed">
                    {formatDate(selectedEvent.received_at)}
                  </Text>
                  <Text size="xs" c="dimmed">
                    {selectedEvent.size} B
                  </Text>
                </Group>
              </div>
              <div style={{ flex: 1, padding: 16, overflow: 'auto' }}>
                <Tabs defaultValue="body" key={selectedEvent.id}>
                  <Tabs.List mb="sm">
                    <Tabs.Tab value="body">Body</Tabs.Tab>
                    <Tabs.Tab value="headers">Headers</Tabs.Tab>
                  </Tabs.List>
                  <Tabs.Panel value="body">
                    <pre className="au-code-block" style={{ whiteSpace: 'pre-wrap' }}>
                      {prettyBody || '(empty body)'}
                    </pre>
                  </Tabs.Panel>
                  <Tabs.Panel value="headers">
                    <pre className="au-code-block" style={{ whiteSpace: 'pre-wrap' }}>
                      {JSON.stringify(parsedHeaders, null, 2)}
                    </pre>
                  </Tabs.Panel>
                </Tabs>
              </div>
            </>
          )}
        </div>
      </Box>

      <Modal opened={createOpen} onClose={() => setCreateOpen(false)} title="New webhook endpoint">
        <Stack gap="sm">
          <Group align="flex-end" gap="xs">
            <TextInput
              label="Name (optional)"
              placeholder="e.g. stripe-events"
              style={{ flex: 1 }}
              value={newName}
              onChange={(e) => setNewName(e.currentTarget.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void handleCreate();
              }}
            />
            <Button
              variant="default"
              leftSection={<HugeiconsIcon icon={ShuffleIcon} size={14} />}
              onClick={() => setNewName(randomSlug())}
            >
              Random
            </Button>
          </Group>
          <Text size="xs" c="dimmed">
            Generates a unique URL under <code className="mono">/hook/&lt;id&gt;</code> that
            captures any HTTP method and sub-path up to 1 MiB.
          </Text>
          <Group justify="flex-end" mt="xs">
            <Button variant="default" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button loading={creating} onClick={() => void handleCreate()}>
              Create webhook
            </Button>
          </Group>
        </Stack>
      </Modal>
    </Stack>
  );
}
