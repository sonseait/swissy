import { useEffect, useState } from 'react';
import { Box, Button, Group, SimpleGrid, Skeleton, Stack, Text } from '@mantine/core';
import { HugeiconsIcon } from '@hugeicons/react';
import {
  ArrowRight01Icon,
  CloudServerIcon,
  FileEditIcon,
  Image01Icon,
  Key01Icon,
  LockPasswordIcon,
  Mail01Icon,
  Note01Icon,
  QrCodeIcon,
  Shield01Icon,
  TextFontIcon,
  WebhookIcon,
} from '@hugeicons/core-free-icons';
import { PageHeader } from '@/components/PageHeader';
import {
  api,
  formatDate,
  type CloudflareAccount,
  type LoginEntry,
  type PasteEntry,
  type TOTPEntry,
  type WebhookEntry,
} from '@/lib/api';
import { navigateTo, type RouteKey } from '@/routes';

interface OverviewData {
  totps: TOTPEntry[];
  logins: LoginEntry[];
  pastes: PasteEntry[];
  webhooks: WebhookEntry[];
  cfAccounts: CloudflareAccount[];
}

export function OverviewPage() {
  const [data, setData] = useState<OverviewData | null>(null);

  useEffect(() => {
    let active = true;
    Promise.all([
      api<TOTPEntry[]>('/api/totps').catch(() => []),
      api<LoginEntry[]>('/api/logins').catch(() => []),
      api<PasteEntry[]>('/api/pastes').catch(() => []),
      api<WebhookEntry[]>('/api/webhooks').catch(() => []),
      api<CloudflareAccount[]>('/api/cloudflare/accounts').catch(() => []),
    ]).then(([totps, logins, pastes, webhooks, cfAccounts]) => {
      if (active) setData({ totps, logins, pastes, webhooks, cfAccounts });
    });
    return () => {
      active = false;
    };
  }, []);

  const recentItems = data
    ? [
        ...data.cfAccounts.slice(0, 2).map((a) => ({
          id: `cf-${a.public_id}`,
          title: a.name,
          sub: `${a.auth_type === 'global_key' ? 'Global API Key' : 'API Token'} · ${a.secret_hint}`,
          badge: 'CLOUDFLARE',
          icon: CloudServerIcon,
          route: 'cloudflare' as RouteKey,
          subPath: undefined as string | undefined,
        })),
        ...data.logins.slice(0, 2).map((l) => ({
          id: `login-${l.public_id}`,
          title: l.username,
          sub: `${l.type || 'Credential'} · ${formatDate(l.updated_at)}`,
          badge: 'LOGIN',
          icon: Key01Icon,
          route: 'logins' as RouteKey,
          subPath: undefined as string | undefined,
        })),
        ...data.pastes.slice(0, 2).map((p) => ({
          id: `paste-${p.public_id}`,
          title: p.title || '(untitled paste)',
          sub: `${p.language} · ${p.size} B`,
          badge: 'PASTE',
          icon: Note01Icon,
          route: 'pastes' as RouteKey,
          subPath: p.public_id as string | undefined,
        })),
      ].slice(0, 4)
    : [];

  const shortcuts: {
    label: string;
    sub: string;
    icon: typeof CloudServerIcon;
    route: RouteKey;
  }[] = [
    {
      label: 'Cloudflare Batch DNS',
      sub: 'Aggregate domains & edit DNS across accounts',
      icon: CloudServerIcon,
      route: 'cloudflare',
    },
    {
      label: 'Temporary Mails',
      sub: 'Create mailboxes & inspect live SMTP messages',
      icon: Mail01Icon,
      route: 'mails',
    },
    {
      label: 'Text & Code Converters',
      sub: 'JSON, YAML, TOML, SQL, Go structs & TypeScript',
      icon: TextFontIcon,
      route: 'text',
    },
    {
      label: 'Image Studio & Markdown',
      sub: 'Crop/convert images or write GFM documents',
      icon: Image01Icon,
      route: 'image',
    },
    {
      label: 'QR & Webhooks',
      sub: 'Generate QR PNGs or capture HTTP hooks live',
      icon: QrCodeIcon,
      route: 'webhooks',
    },
  ];

  return (
    <Stack gap="lg">
      <PageHeader
        eyebrow="Your workspace, at a glance"
        title="Welcome back to Swissy"
        subtitle="A calm, private home for your developer utilities, test inboxes, credentials, and multi-account DNS."
      />

      <Box
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))',
          gap: 16,
        }}
      >
        <div className="au-hero-card" style={{ gridColumn: 'span 1' }}>
          <div>
            <div className="au-hero-eyebrow">Aurora Developer Control Plane</div>
            <h2 className="au-hero-title">Every utility, in good hands.</h2>
            <p className="au-hero-sub">
              Manage multi-account Cloudflare DNS records, live SMTP inboxes, TOTP secrets, and
              everyday code converters from one unified workspace.
            </p>
          </div>
          <Group gap="sm">
            <Button
              radius="md"
              size="sm"
              rightSection={<HugeiconsIcon icon={ArrowRight01Icon} size={15} />}
              onClick={() => navigateTo('cloudflare')}
              styles={{
                root: {
                  backgroundColor: '#fffaf7',
                  color: '#8c3d24',
                  fontWeight: 700,
                },
              }}
            >
              Manage Cloudflare
            </Button>
            <Button
              radius="md"
              size="sm"
              variant="outline"
              onClick={() => navigateTo('totps')}
              styles={{
                root: {
                  borderColor: 'rgba(255, 232, 222, 0.35)',
                  color: '#fff8f4',
                  backgroundColor: 'rgba(255, 255, 255, 0.08)',
                },
              }}
            >
              Open TOTPs
            </Button>
          </Group>
        </div>

        <div className="au-card" style={{ padding: '20px 22px' }}>
          <Group justify="space-between" mb="sm">
            <Group gap="sm">
              <span className="au-icon-box">
                <HugeiconsIcon icon={Shield01Icon} size={17} />
              </span>
              <Text fw={700} size="sm">
                Workspace identity
              </Text>
            </Group>
            <span className="au-status-pill ok">Online</span>
          </Group>

          <div className="au-kv-row">
            <span className="au-kv-k">Control plane</span>
            <span className="au-kv-v mono">{window.location.host}</span>
          </div>
          <div className="au-kv-row">
            <span className="au-kv-k">Cloudflare accounts</span>
            <span className="au-kv-v">
              {data ? `${data.cfAccounts.length} connected` : 'Loading…'}
            </span>
          </div>
          <div className="au-kv-row">
            <span className="au-kv-k">Persistence</span>
            <span className="au-kv-v">Local SQLite</span>
          </div>
        </div>
      </Box>

      <SimpleGrid cols={{ base: 1, sm: 3 }} spacing="md">
        <div
          className="au-card"
          style={{ padding: '18px 20px', cursor: 'pointer' }}
          onClick={() => navigateTo('totps')}
        >
          <Group gap="sm" mb="md">
            <span className="au-icon-box">
              <HugeiconsIcon icon={LockPasswordIcon} size={17} />
            </span>
            <Text size="sm" fw={600} c="dimmed">
              Vault entries
            </Text>
          </Group>
          {data ? (
            <>
              <Text fz={30} fw={800} lh={1.1} className="mono">
                {data.totps.length + data.logins.length}
              </Text>
              <Text size="xs" c="dimmed" mt={6}>
                {data.totps.length} TOTPs · {data.logins.length} logins
              </Text>
            </>
          ) : (
            <Skeleton height={44} />
          )}
        </div>

        <div
          className="au-card"
          style={{ padding: '18px 20px', cursor: 'pointer' }}
          onClick={() => navigateTo('cloudflare')}
        >
          <Group gap="sm" mb="md">
            <span className="au-icon-box">
              <HugeiconsIcon icon={CloudServerIcon} size={17} />
            </span>
            <Text size="sm" fw={600} c="dimmed">
              Cloudflare accounts
            </Text>
          </Group>
          {data ? (
            <>
              <Text fz={30} fw={800} lh={1.1} className="mono">
                {data.cfAccounts.length}
              </Text>
              <Text size="xs" c="dimmed" mt={6}>
                Multi-account DNS batch ready
              </Text>
            </>
          ) : (
            <Skeleton height={44} />
          )}
        </div>

        <div
          className="au-card"
          style={{ padding: '18px 20px', cursor: 'pointer' }}
          onClick={() => navigateTo('webhooks')}
        >
          <Group gap="sm" mb="md">
            <span className="au-icon-box">
              <HugeiconsIcon icon={WebhookIcon} size={17} />
            </span>
            <Text size="sm" fw={600} c="dimmed">
              Capture & share
            </Text>
          </Group>
          {data ? (
            <>
              <Text fz={30} fw={800} lh={1.1} className="mono">
                {data.pastes.length + data.webhooks.length}
              </Text>
              <Text size="xs" c="dimmed" mt={6}>
                {data.pastes.length} pastes · {data.webhooks.length} webhooks
              </Text>
            </>
          ) : (
            <Skeleton height={44} />
          )}
        </div>
      </SimpleGrid>

      <SimpleGrid cols={{ base: 1, md: 2 }} spacing="md">
        <div className="au-card" style={{ overflow: 'hidden' }}>
          <Group justify="space-between" p="md" px="lg">
            <Group gap="sm">
              <span className="au-icon-box">
                <HugeiconsIcon icon={FileEditIcon} size={17} />
              </span>
              <div>
                <Text fw={700} size="sm">
                  Recent activity
                </Text>
                <Text size="xs" c="dimmed">
                  Latest accounts, credentials, and snippets
                </Text>
              </div>
            </Group>
            <Button
              variant="subtle"
              size="xs"
              rightSection={<HugeiconsIcon icon={ArrowRight01Icon} size={13} />}
              onClick={() => navigateTo('logins')}
            >
              View all
            </Button>
          </Group>

          {!data ? (
            <Stack p="md" gap="xs">
              <Skeleton height={46} />
              <Skeleton height={46} />
            </Stack>
          ) : recentItems.length === 0 ? (
            <Text size="sm" c="dimmed" p="lg" pt="xs">
              Nothing stored yet. Add a Cloudflare account, TOTP, login, or paste to get started.
            </Text>
          ) : (
            recentItems.map((item) => (
              <div
                key={item.id}
                className="au-list-row clickable"
                onClick={() => navigateTo(item.route, item.subPath)}
              >
                <Group gap="sm" wrap="nowrap" style={{ minWidth: 0 }}>
                  <span className="au-icon-box au-icon-box-sm">
                    <HugeiconsIcon icon={item.icon} size={15} />
                  </span>
                  <div style={{ minWidth: 0 }}>
                    <Text size="sm" fw={600} truncate>
                      {item.title}
                    </Text>
                    <Text size="xs" c="dimmed" truncate className="mono">
                      {item.sub}
                    </Text>
                  </div>
                </Group>
                <span className="au-status-pill brand">{item.badge}</span>
              </div>
            ))
          )}
        </div>

        <div className="au-card" style={{ overflow: 'hidden' }}>
          <Group gap="sm" p="md" px="lg">
            <span className="au-icon-box">
              <HugeiconsIcon icon={TextFontIcon} size={17} />
            </span>
            <div>
              <Text fw={700} size="sm">
                Workspace shortcuts
              </Text>
              <Text size="xs" c="dimmed">
                Everything you need, close at hand
              </Text>
            </div>
          </Group>

          {shortcuts.map((s) => (
            <div
              key={s.label}
              className="au-list-row clickable"
              onClick={() => navigateTo(s.route)}
            >
              <Group gap="sm" wrap="nowrap" style={{ minWidth: 0 }}>
                <span className="au-icon-box au-icon-box-sm">
                  <HugeiconsIcon icon={s.icon} size={15} />
                </span>
                <div style={{ minWidth: 0 }}>
                  <Text size="sm" fw={600}>
                    {s.label}
                  </Text>
                  <Text size="xs" c="dimmed" truncate>
                    {s.sub}
                  </Text>
                </div>
              </Group>
              <span style={{ color: 'var(--au-dim)' }}>
                <HugeiconsIcon icon={ArrowRight01Icon} size={15} />
              </span>
            </div>
          ))}
        </div>
      </SimpleGrid>
    </Stack>
  );
}
