import { useEffect, useMemo, useState } from 'react';
import {
  ActionIcon,
  Button,
  Group,
  Modal,
  Select,
  SimpleGrid,
  Stack,
  Text,
  Textarea,
  TextInput,
  Tooltip,
} from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { HugeiconsIcon } from '@hugeicons/react';
import {
  Add01Icon,
  ArrowLeft01Icon,
  Copy01Icon,
  Delete02Icon,
  Link01Icon,
  Note01Icon,
  Share01Icon,
} from '@hugeicons/core-free-icons';
import hljs from 'highlight.js';
import { PageHeader } from '@/components/PageHeader';
import { api, copyText, formatDate, type PasteEntry } from '@/lib/api';
import { navigateTo } from '@/routes';

const PASTE_LANGS = [
  'plain', 'bash', 'c', 'cpp', 'css', 'diff', 'dockerfile', 'go', 'graphql',
  'html', 'ini', 'java', 'javascript', 'json', 'kotlin', 'lua', 'markdown',
  'nginx', 'php', 'python', 'ruby', 'rust', 'scala', 'shell', 'sql', 'swift',
  'toml', 'typescript', 'xml', 'yaml',
];

const EXPIRES_OPTS = [
  { value: '', label: 'Never' },
  { value: '15m', label: '15 minutes' },
  { value: '1h', label: '1 hour' },
  { value: '1d', label: '1 day' },
  { value: '7d', label: '7 days' },
  { value: '30d', label: '30 days' },
];

interface PastesPageProps {
  publicId: string;
}

export function PastesPage({ publicId }: PastesPageProps) {
  const [pastes, setPastes] = useState<PasteEntry[]>([]);
  const [detail, setDetail] = useState<PasteEntry | null>(null);
  const [notFound, setNotFound] = useState(false);

  const [createOpen, setCreateOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [lang, setLang] = useState('plain');
  const [expires, setExpires] = useState('');
  const [body, setBody] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let alive = true;
    if (publicId) {
      setNotFound(false);
      api<PasteEntry>(`/api/pastes/${encodeURIComponent(publicId)}`)
        .then((p) => alive && setDetail(p))
        .catch(() => alive && setNotFound(true));
    } else {
      setDetail(null);
      api<PasteEntry[]>('/api/pastes')
        .then((list) => alive && setPastes(list))
        .catch(() => alive && setPastes([]));
    }
    return () => {
      alive = false;
    };
  }, [publicId]);

  const highlightedHtml = useMemo(() => {
    if (!detail) return '';
    try {
      if (detail.language && detail.language !== 'plain' && hljs.getLanguage(detail.language)) {
        return hljs.highlight(detail.body, { language: detail.language }).value;
      }
      return hljs.highlightAuto(detail.body).value;
    } catch {
      return detail.body;
    }
  }, [detail]);

  const handleCreate = async () => {
    if (!body.trim()) {
      notifications.show({ color: 'orange', message: 'Paste body is required' });
      return;
    }
    setSaving(true);
    try {
      const created = await api<PasteEntry>('/api/pastes', {
        method: 'POST',
        body: JSON.stringify({
          title: title.trim(),
          language: lang,
          expires_in: expires,
          body,
        }),
      });
      setTitle('');
      setLang('plain');
      setExpires('');
      setBody('');
      setCreateOpen(false);
      notifications.show({ message: 'Paste created' });
      navigateTo('pastes', created.public_id);
    } catch (err) {
      notifications.show({ color: 'red', message: (err as Error).message });
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (pid: string) => {
    if (!window.confirm('Delete this paste?')) return;
    try {
      await api(`/api/pastes/${encodeURIComponent(pid)}`, { method: 'DELETE' });
      notifications.show({ message: 'Paste deleted' });
      if (publicId) navigateTo('pastes');
      else setPastes((prev) => prev.filter((p) => p.public_id !== pid));
    } catch (err) {
      notifications.show({ color: 'red', message: (err as Error).message });
    }
  };

  if (publicId) {
    if (notFound) {
      return (
        <Stack gap="md">
          <Button
            variant="default"
            w="fit-content"
            leftSection={<HugeiconsIcon icon={ArrowLeft01Icon} size={15} />}
            onClick={() => navigateTo('pastes')}
          >
            All pastes
          </Button>
          <div className="au-card" style={{ padding: 28 }}>
            <Text c="red">Paste not found or expired.</Text>
          </div>
        </Stack>
      );
    }
    if (!detail) return null;

    const rawUrl = `${window.location.origin}/p/${detail.public_id}`;
    const shareUrl = `${window.location.origin}/#/pastes/${detail.public_id}`;

    return (
      <Stack gap="md">
        <PageHeader
          eyebrow={`Paste · ${detail.language}`}
          title={detail.title || '(untitled paste)'}
          subtitle={`${detail.size} bytes · created ${formatDate(detail.created_at)}${detail.expires_at ? ` · expires ${formatDate(detail.expires_at)}` : ''}`}
          right={
            <Group gap="xs">
              <Button
                size="xs"
                variant="default"
                leftSection={<HugeiconsIcon icon={ArrowLeft01Icon} size={14} />}
                onClick={() => navigateTo('pastes')}
              >
                All pastes
              </Button>
              <Button
                size="xs"
                variant="default"
                leftSection={<HugeiconsIcon icon={Copy01Icon} size={14} />}
                onClick={async () => {
                  await copyText(detail.body);
                  notifications.show({ message: 'Copied snippet body' });
                }}
              >
                Copy body
              </Button>
              <Button
                size="xs"
                variant="default"
                leftSection={<HugeiconsIcon icon={Share01Icon} size={14} />}
                onClick={async () => {
                  await copyText(shareUrl);
                  notifications.show({ message: 'Copied share URL' });
                }}
              >
                Share link
              </Button>
              <Button
                size="xs"
                variant="default"
                component="a"
                href={rawUrl}
                target="_blank"
                rel="noopener noreferrer"
                leftSection={<HugeiconsIcon icon={Link01Icon} size={14} />}
              >
                Raw
              </Button>
              <Button
                size="xs"
                variant="subtle"
                color="red"
                leftSection={<HugeiconsIcon icon={Delete02Icon} size={14} />}
                onClick={() => void handleDelete(detail.public_id)}
              >
                Delete
              </Button>
            </Group>
          }
        />

        <div className="au-card" style={{ padding: 18 }}>
          <pre className="au-code-block" style={{ maxHeight: '70vh' }}>
            <code
              className={`hljs language-${detail.language}`}
              dangerouslySetInnerHTML={{ __html: highlightedHtml }}
            />
          </pre>
        </div>
      </Stack>
    );
  }

  return (
    <Stack gap="lg">
      <PageHeader
        eyebrow="Snippet sharing"
        title="Pastes"
        subtitle="Share syntax-highlighted snippets with direct raw URLs and optional expiration."
        right={
          <Button
            leftSection={<HugeiconsIcon icon={Add01Icon} size={16} />}
            onClick={() => setCreateOpen(true)}
          >
            New paste
          </Button>
        }
      />

      {pastes.length === 0 ? (
        <div className="au-card" style={{ padding: '36px 24px', textAlign: 'center' }}>
          <Text size="sm" c="dimmed">
            No pastes yet. Create your first snippet.
          </Text>
        </div>
      ) : (
        <SimpleGrid cols={{ base: 1, sm: 2, lg: 3 }} spacing="md">
          {pastes.map((p) => (
            <div
              key={p.public_id}
              className="au-card"
              style={{ padding: '16px 18px', cursor: 'pointer', display: 'flex', flexDirection: 'column', gap: 10 }}
              onClick={() => navigateTo('pastes', p.public_id)}
            >
              <Group justify="space-between" wrap="nowrap">
                <Group gap="xs" wrap="nowrap" style={{ minWidth: 0 }}>
                  <span className="au-icon-box au-icon-box-sm">
                    <HugeiconsIcon icon={Note01Icon} size={15} />
                  </span>
                  <Text size="sm" fw={700} truncate>
                    {p.title || '(untitled)'}
                  </Text>
                </Group>
                <Group gap={6} wrap="nowrap">
                  <span className="au-status-pill brand">{p.language}</span>
                  <Tooltip label="Delete">
                    <ActionIcon
                      size="xs"
                      variant="subtle"
                      color="red"
                      aria-label="Delete paste"
                      onClick={(e) => {
                        e.stopPropagation();
                        void handleDelete(p.public_id);
                      }}
                    >
                      <HugeiconsIcon icon={Delete02Icon} size={13} />
                    </ActionIcon>
                  </Tooltip>
                </Group>
              </Group>

              <pre
                className="au-code-block"
                style={{
                  fontSize: 11.5,
                  maxHeight: 120,
                  overflow: 'hidden',
                  padding: '10px 12px',
                  color: 'var(--au-muted)',
                }}
              >
                {(p.body || '').slice(0, 260)}
              </pre>

              <Group justify="space-between">
                <Text size="xs" c="dimmed" className="mono">
                  {p.size} B
                </Text>
                <Text size="xs" c="dimmed">
                  {formatDate(p.created_at)}
                </Text>
              </Group>
            </div>
          ))}
        </SimpleGrid>
      )}

      <Modal opened={createOpen} onClose={() => setCreateOpen(false)} title="New paste" size="xl">
        <Stack gap="sm">
          <Group grow>
            <TextInput
              label="Title (optional)"
              placeholder="e.g. nginx.conf"
              value={title}
              onChange={(e) => setTitle(e.currentTarget.value)}
            />
            <Select
              label="Language"
              searchable
              data={PASTE_LANGS}
              value={lang}
              onChange={(v) => setLang(v || 'plain')}
            />
            <Select
              label="Expires"
              data={EXPIRES_OPTS}
              value={expires}
              onChange={(v) => setExpires(v ?? '')}
            />
          </Group>
          <Textarea
            label="Body"
            placeholder="Paste code or text…"
            minRows={12}
            autosize
            maxRows={22}
            value={body}
            onChange={(e) => setBody(e.currentTarget.value)}
            styles={{
              input: {
                fontFamily: '"JetBrains Mono", monospace',
                fontSize: 13,
              },
            }}
          />
          <Group justify="flex-end" mt="xs">
            <Button variant="default" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button loading={saving} onClick={() => void handleCreate()}>
              Create paste
            </Button>
          </Group>
        </Stack>
      </Modal>
    </Stack>
  );
}
