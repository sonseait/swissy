import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActionIcon,
  Alert,
  Badge,
  Box,
  Button,
  Checkbox,
  Group,
  SimpleGrid,
  Skeleton,
  Stack,
  Text,
  TextInput,
  Tooltip,
} from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { HugeiconsIcon } from '@hugeicons/react';
import {
  Add01Icon,
  Alert02Icon,
  CloudIcon,
  CloudServerIcon,
  Copy01Icon,
  Delete02Icon,
  Edit02Icon,
  Layers01Icon,
  RefreshIcon,
  Search01Icon,
  Settings01Icon,
} from '@hugeicons/core-free-icons';
import { PageHeader } from '@/components/PageHeader';
import {
  api,
  copyText,
  type CloudflareAccount,
  type CloudflareDNSRecord,
  type CloudflareZone,
  type CloudflareZoneError,
  type CloudflareZonesResponse,
} from '@/lib/api';
import { AccountFormModal, AccountsManagerModal } from './cloudflare/AccountModals';
import { BatchModal } from './cloudflare/BatchModal';
import { RecordModal } from './cloudflare/RecordModal';
import {
  accountColor,
  CF_PROXYABLE_TYPES,
  formatTTL,
  shortHost,
  zoneKey,
} from './cloudflare/helpers';

export function CloudflarePage() {
  const [accounts, setAccounts] = useState<CloudflareAccount[]>([]);
  const [zones, setZones] = useState<CloudflareZone[]>([]);
  const [zoneErrors, setZoneErrors] = useState<CloudflareZoneError[]>([]);
  const [zonesLoading, setZonesLoading] = useState(true);

  const [accountFilter, setAccountFilter] = useState('');
  const [domainSearch, setDomainSearch] = useState('');
  const [selectedZoneKeys, setSelectedZoneKeys] = useState<Set<string>>(() => new Set());
  const [activeZoneKey, setActiveZoneKey] = useState('');

  const [records, setRecords] = useState<CloudflareDNSRecord[]>([]);
  const [recordsLoading, setRecordsLoading] = useState(false);
  const [recordsError, setRecordsError] = useState('');
  const [recordSearch, setRecordSearch] = useState('');
  const [recordTypeFilter, setRecordTypeFilter] = useState('');
  const [selectedRecordIds, setSelectedRecordIds] = useState<Set<string>>(() => new Set());
  const [togglingRecordId, setTogglingRecordId] = useState<string | null>(null);

  const [mgrOpen, setMgrOpen] = useState(false);
  const [accFormOpen, setAccFormOpen] = useState(false);
  const [editingAccount, setEditingAccount] = useState<CloudflareAccount | null>(null);
  const [recordModal, setRecordModal] = useState<{
    open: boolean;
    record: CloudflareDNSRecord | null;
    duplicate?: boolean;
  }>({ open: false, record: null });
  const [batchOpen, setBatchOpen] = useState(false);
  const [batchPresetKeys, setBatchPresetKeys] = useState<string[]>([]);

  const loadZones = useCallback(async () => {
    setZonesLoading(true);
    try {
      const res = await api<CloudflareZonesResponse>('/api/cloudflare/zones');
      setAccounts(res.accounts || []);
      setZones(res.zones || []);
      setZoneErrors(res.errors || []);
      const validKeys = new Set((res.zones || []).map((z) => zoneKey(z.account_id, z.id)));
      setSelectedZoneKeys((prev) => new Set([...prev].filter((k) => validKeys.has(k))));
      setActiveZoneKey((prev) => (prev && validKeys.has(prev) ? prev : ''));
    } catch (err) {
      notifications.show({ color: 'red', message: `Sync failed: ${(err as Error).message}` });
    } finally {
      setZonesLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadZones();
  }, [loadZones]);

  const activeZone = useMemo(
    () => zones.find((z) => zoneKey(z.account_id, z.id) === activeZoneKey) || null,
    [zones, activeZoneKey],
  );

  const loadRecords = useCallback(async (z: CloudflareZone) => {
    setRecordsLoading(true);
    setRecordsError('');
    setSelectedRecordIds(new Set());
    try {
      const list = await api<CloudflareDNSRecord[]>(
        `/api/cloudflare/accounts/${encodeURIComponent(z.account_id)}/zones/${encodeURIComponent(z.id)}/records`,
      );
      setRecords(list || []);
    } catch (err) {
      setRecords([]);
      setRecordsError((err as Error).message);
    } finally {
      setRecordsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (activeZone) {
      setRecordSearch('');
      setRecordTypeFilter('');
      void loadRecords(activeZone);
    } else {
      setRecords([]);
    }
  }, [activeZone, loadRecords]);

  const allAccIds = useMemo(() => accounts.map((a) => a.public_id), [accounts]);
  const zoneCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const z of zones) counts[z.account_id] = (counts[z.account_id] || 0) + 1;
    return counts;
  }, [zones]);

  const filteredZones = useMemo(() => {
    const q = domainSearch.trim().toLowerCase();
    return zones.filter((z) => {
      if (accountFilter && z.account_id !== accountFilter) return false;
      if (!q) return true;
      return (
        z.name.toLowerCase().includes(q) ||
        z.account_name.toLowerCase().includes(q) ||
        z.status.toLowerCase().includes(q) ||
        (z.plan || '').toLowerCase().includes(q)
      );
    });
  }, [zones, accountFilter, domainSearch]);

  const typeCounts = useMemo(() => {
    const map: Record<string, number> = {};
    for (const r of records) map[r.type] = (map[r.type] || 0) + 1;
    return map;
  }, [records]);

  const filteredRecords = useMemo(() => {
    const q = recordSearch.trim().toLowerCase();
    return records.filter((r) => {
      if (recordTypeFilter && r.type !== recordTypeFilter) return false;
      if (!q) return true;
      return (
        r.name.toLowerCase().includes(q) ||
        r.content.toLowerCase().includes(q) ||
        r.type.toLowerCase().includes(q) ||
        (r.comment || '').toLowerCase().includes(q)
      );
    });
  }, [records, recordSearch, recordTypeFilter]);

  const handleToggleProxy = async (zone: CloudflareZone, rec: CloudflareDNSRecord) => {
    setTogglingRecordId(rec.id);
    const nextProxied = !rec.proxied;
    try {
      const updated = await api<CloudflareDNSRecord>(
        `/api/cloudflare/accounts/${encodeURIComponent(zone.account_id)}/zones/${encodeURIComponent(zone.id)}/records/${encodeURIComponent(rec.id)}`,
        {
          method: 'PATCH',
          body: JSON.stringify({
            type: rec.type,
            name: rec.name,
            content: rec.content,
            ttl: nextProxied ? 1 : rec.ttl || 1,
            proxied: nextProxied,
          }),
        },
      );
      setRecords((prev) => prev.map((r) => (r.id === rec.id ? updated : r)));
      notifications.show({
        message: nextProxied ? 'Cloudflare proxy enabled' : 'Switched to DNS only',
      });
    } catch (err) {
      notifications.show({ color: 'red', message: (err as Error).message });
    } finally {
      setTogglingRecordId(null);
    }
  };

  const handleDeleteRecord = async (zone: CloudflareZone, rec: CloudflareDNSRecord) => {
    if (!window.confirm(`Delete ${rec.type} "${rec.name}" (${rec.content})?`)) return;
    try {
      await api(
        `/api/cloudflare/accounts/${encodeURIComponent(zone.account_id)}/zones/${encodeURIComponent(zone.id)}/records/${encodeURIComponent(rec.id)}`,
        { method: 'DELETE' },
      );
      setRecords((prev) => prev.filter((r) => r.id !== rec.id));
      setSelectedRecordIds((prev) => {
        const next = new Set(prev);
        next.delete(rec.id);
        return next;
      });
      notifications.show({ message: 'DNS record deleted' });
    } catch (err) {
      notifications.show({ color: 'red', message: (err as Error).message });
    }
  };

  const handleBulkRecordsProxy = async (proxied: boolean) => {
    if (!activeZone) return;
    const targets = records.filter(
      (r) => selectedRecordIds.has(r.id) && (r.proxiable || CF_PROXYABLE_TYPES.has(r.type)),
    );
    if (!targets.length) {
      notifications.show({ color: 'orange', message: 'No proxyable records selected' });
      return;
    }
    let ok = 0;
    for (const rec of targets) {
      if (rec.proxied === proxied) {
        ok++;
        continue;
      }
      try {
        const updated = await api<CloudflareDNSRecord>(
          `/api/cloudflare/accounts/${encodeURIComponent(activeZone.account_id)}/zones/${encodeURIComponent(activeZone.id)}/records/${encodeURIComponent(rec.id)}`,
          {
            method: 'PATCH',
            body: JSON.stringify({
              type: rec.type,
              name: rec.name,
              content: rec.content,
              ttl: proxied ? 1 : rec.ttl || 1,
              proxied,
            }),
          },
        );
        setRecords((prev) => prev.map((r) => (r.id === rec.id ? updated : r)));
        ok++;
      } catch {
        // continue
      }
    }
    setSelectedRecordIds(new Set());
    notifications.show({ message: `Updated ${ok} record(s)` });
  };

  const handleBulkDeleteRecords = async () => {
    if (!activeZone) return;
    const targets = records.filter((r) => selectedRecordIds.has(r.id));
    if (!targets.length) return;
    if (!window.confirm(`Delete ${targets.length} selected DNS record(s) on ${activeZone.name}?`)) {
      return;
    }
    let ok = 0;
    for (const rec of targets) {
      try {
        await api(
          `/api/cloudflare/accounts/${encodeURIComponent(activeZone.account_id)}/zones/${encodeURIComponent(activeZone.id)}/records/${encodeURIComponent(rec.id)}`,
          { method: 'DELETE' },
        );
        setRecords((prev) => prev.filter((r) => r.id !== rec.id));
        ok++;
      } catch {
        // continue
      }
    }
    setSelectedRecordIds(new Set());
    notifications.show({ message: `Deleted ${ok} record(s)` });
  };

  const openBatch = (preset?: string[]) => {
    setBatchPresetKeys(
      preset ??
        (selectedZoneKeys.size
          ? [...selectedZoneKeys]
          : filteredZones.map((z) => zoneKey(z.account_id, z.id))),
    );
    setBatchOpen(true);
  };

  const visibleZoneKeys = filteredZones.map((z) => zoneKey(z.account_id, z.id));
  const allVisibleZonesSelected =
    visibleZoneKeys.length > 0 && visibleZoneKeys.every((k) => selectedZoneKeys.has(k));
  const allVisibleRecordsSelected =
    filteredRecords.length > 0 && filteredRecords.every((r) => selectedRecordIds.has(r.id));

  return (
    <Stack gap="md">
      <PageHeader
        eyebrow="Multi-account DNS control plane"
        title="Cloudflare Batch"
        subtitle="Aggregate domains across multiple Cloudflare API keys into one screen, manage DNS visually, and apply batch updates with dry-run previews."
        right={
          <Group gap="xs">
            <Button
              variant="default"
              leftSection={<HugeiconsIcon icon={Settings01Icon} size={15} />}
              onClick={() => setMgrOpen(true)}
            >
              Accounts ({accounts.length})
            </Button>
            <Button
              variant="default"
              loading={zonesLoading}
              leftSection={<HugeiconsIcon icon={RefreshIcon} size={15} />}
              onClick={() => void loadZones()}
            >
              Sync
            </Button>
            <Button
              leftSection={<HugeiconsIcon icon={Layers01Icon} size={15} />}
              disabled={zones.length === 0}
              onClick={() => openBatch()}
            >
              Batch DNS{selectedZoneKeys.size ? ` (${selectedZoneKeys.size})` : ''}
            </Button>
          </Group>
        }
      />

      {zoneErrors.length > 0 && (
        <Alert
          variant="light"
          color="red"
          icon={<HugeiconsIcon icon={Alert02Icon} size={16} />}
          title="Some Cloudflare accounts failed to sync"
        >
          <Stack gap={4}>
            {zoneErrors.map((e) => (
              <Group key={e.account_id} justify="space-between">
                <Text size="xs">
                  <strong>{e.account_name}:</strong> {e.error}
                </Text>
                <Button
                  size="compact-xs"
                  variant="subtle"
                  onClick={() => {
                    const acc = accounts.find((a) => a.public_id === e.account_id);
                    if (acc) {
                      setEditingAccount(acc);
                      setAccFormOpen(true);
                    }
                  }}
                >
                  Edit credentials
                </Button>
              </Group>
            ))}
          </Stack>
        </Alert>
      )}

      {!zonesLoading && accounts.length === 0 ? (
        <div className="au-hero-card" style={{ maxWidth: 640 }}>
          <div>
            <div className="au-hero-eyebrow">Get started</div>
            <h2 className="au-hero-title">Connect your first Cloudflare account.</h2>
            <p className="au-hero-sub">
              Add one or more Cloudflare API Tokens (Zone:Read + DNS:Edit) or Global API Keys to
              view and manage all your domains from a single unified DNS console.
            </p>
          </div>
          <Group>
            <Button
              leftSection={<HugeiconsIcon icon={Add01Icon} size={16} />}
              onClick={() => {
                setEditingAccount(null);
                setAccFormOpen(true);
              }}
              styles={{
                root: { backgroundColor: '#fffaf7', color: '#8c3d24', fontWeight: 700 },
              }}
            >
              Add Cloudflare account
            </Button>
          </Group>
        </div>
      ) : (
        <>
          {/* Account Filter Bar */}
          <div className="au-card" style={{ padding: '12px 16px' }}>
            <Group gap="xs" wrap="wrap">
              <Badge
                size="lg"
                variant={accountFilter === '' ? 'filled' : 'light'}
                color={accountFilter === '' ? 'aurora' : 'gray'}
                style={{ cursor: 'pointer', textTransform: 'none' }}
                onClick={() => setAccountFilter('')}
              >
                All accounts ({zones.length})
              </Badge>
              {accounts.map((a) => {
                const active = accountFilter === a.public_id;
                const color = accountColor(a.public_id, allAccIds);
                return (
                  <Badge
                    key={a.public_id}
                    size="lg"
                    variant={active ? 'filled' : 'light'}
                    color={active ? 'aurora' : 'gray'}
                    style={{ cursor: 'pointer', textTransform: 'none' }}
                    leftSection={
                      <span
                        style={{
                          width: 8,
                          height: 8,
                          borderRadius: '50%',
                          background: active ? '#fff' : color,
                          display: 'inline-block',
                        }}
                      />
                    }
                    onClick={() => setAccountFilter(a.public_id)}
                  >
                    {a.name} ({zoneCounts[a.public_id] || 0})
                  </Badge>
                );
              })}
            </Group>
          </div>

          {/* Unified Split Screen */}
          <Box
            style={{
              display: 'grid',
              gridTemplateColumns: 'minmax(290px, 340px) minmax(0, 1fr)',
              gap: 16,
              alignItems: 'start',
            }}
          >
            {/* Left: Unified Domain List */}
            <div
              className="au-card"
              style={{
                overflow: 'hidden',
                display: 'flex',
                flexDirection: 'column',
                maxHeight: 'calc(100vh - 280px)',
                minHeight: 480,
              }}
            >
              <Stack gap="xs" p="sm" style={{ borderBottom: '1px solid var(--au-border)' }}>
                <TextInput
                  size="xs"
                  placeholder="Search domains, accounts, plan…"
                  leftSection={<HugeiconsIcon icon={Search01Icon} size={14} />}
                  value={domainSearch}
                  onChange={(e) => setDomainSearch(e.currentTarget.value)}
                />
                <Group justify="space-between">
                  <Checkbox
                    size="xs"
                    label={`All visible (${filteredZones.length})`}
                    checked={allVisibleZonesSelected}
                    disabled={filteredZones.length === 0}
                    onChange={(e) => {
                      const checked = e.currentTarget.checked;
                      setSelectedZoneKeys((prev) => {
                        const next = new Set(prev);
                        visibleZoneKeys.forEach((k) => (checked ? next.add(k) : next.delete(k)));
                        return next;
                      });
                    }}
                  />
                  {selectedZoneKeys.size > 0 && (
                    <Group gap={6}>
                      <Button
                        size="compact-xs"
                        variant="light"
                        onClick={() => openBatch([...selectedZoneKeys])}
                      >
                        Batch ({selectedZoneKeys.size})
                      </Button>
                      <Button
                        size="compact-xs"
                        variant="subtle"
                        color="gray"
                        onClick={() => setSelectedZoneKeys(new Set())}
                      >
                        Clear
                      </Button>
                    </Group>
                  )}
                </Group>
              </Stack>

              <div style={{ flex: 1, overflowY: 'auto' }}>
                {zonesLoading && zones.length === 0 ? (
                  <Stack p="sm" gap="xs">
                    <Skeleton height={52} />
                    <Skeleton height={52} />
                    <Skeleton height={52} />
                  </Stack>
                ) : filteredZones.length === 0 ? (
                  <Text size="xs" c="dimmed" p="md">
                    No domains match your filter.
                  </Text>
                ) : (
                  filteredZones.map((z) => {
                    const k = zoneKey(z.account_id, z.id);
                    const isActive = k === activeZoneKey;
                    const isChecked = selectedZoneKeys.has(k);
                    const color = accountColor(z.account_id, allAccIds);
                    return (
                      <div
                        key={k}
                        className="au-list-row clickable"
                        style={{
                          padding: '11px 14px',
                          background: isActive ? 'var(--au-nav-active)' : undefined,
                        }}
                        onClick={() => setActiveZoneKey(k)}
                      >
                        <Group gap="sm" wrap="nowrap" style={{ minWidth: 0, flex: 1 }}>
                          <Checkbox
                            size="xs"
                            checked={isChecked}
                            aria-label={`Select ${z.name}`}
                            onClick={(e) => e.stopPropagation()}
                            onChange={(e) => {
                              const checked = e.currentTarget.checked;
                              setSelectedZoneKeys((prev) => {
                                const next = new Set(prev);
                                if (checked) next.add(k);
                                else next.delete(k);
                                return next;
                              });
                            }}
                          />
                          <div style={{ minWidth: 0, flex: 1 }}>
                            <Group gap={6} wrap="nowrap">
                              <span
                                style={{
                                  width: 7,
                                  height: 7,
                                  borderRadius: '50%',
                                  flexShrink: 0,
                                  background: z.paused
                                    ? '#999'
                                    : z.status === 'active'
                                      ? '#46c982'
                                      : '#e6a23c',
                                }}
                              />
                              <Text size="sm" fw={700} className="mono" truncate>
                                {z.name}
                              </Text>
                            </Group>
                            <Group gap={6} mt={3}>
                              <span
                                style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: 5,
                                  fontSize: 11,
                                  color: 'var(--au-muted)',
                                }}
                              >
                                <span
                                  style={{
                                    width: 6,
                                    height: 6,
                                    borderRadius: '50%',
                                    background: color,
                                  }}
                                />
                                {z.account_name}
                              </span>
                              {z.plan && (
                                <Text size="xs" c="dimmed">
                                  · {z.plan.replace(/\s*Website$/i, '')}
                                </Text>
                              )}
                            </Group>
                          </div>
                        </Group>
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            {/* Right: DNS Workspace or Overview */}
            <div className="au-card" style={{ overflow: 'hidden', minHeight: 480 }}>
              {!activeZone ? (
                <Stack p="lg" gap="lg">
                  <SimpleGrid cols={{ base: 2, sm: 4 }} spacing="sm">
                    <div className="au-card" style={{ padding: '14px 16px' }}>
                      <Text size="xs" c="dimmed" fw={700} tt="uppercase">
                        Accounts
                      </Text>
                      <Text fz={24} fw={800} className="mono" mt={4}>
                        {accounts.length}
                      </Text>
                    </div>
                    <div className="au-card" style={{ padding: '14px 16px' }}>
                      <Text size="xs" c="dimmed" fw={700} tt="uppercase">
                        Total domains
                      </Text>
                      <Text fz={24} fw={800} className="mono" mt={4}>
                        {zones.length}
                      </Text>
                    </div>
                    <div className="au-card" style={{ padding: '14px 16px' }}>
                      <Text size="xs" c="dimmed" fw={700} tt="uppercase">
                        Active
                      </Text>
                      <Text fz={24} fw={800} className="mono" c="teal" mt={4}>
                        {zones.filter((z) => z.status === 'active' && !z.paused).length}
                      </Text>
                    </div>
                    <div className="au-card" style={{ padding: '14px 16px' }}>
                      <Text size="xs" c="dimmed" fw={700} tt="uppercase">
                        Selected
                      </Text>
                      <Text fz={24} fw={800} className="mono" mt={4}>
                        {selectedZoneKeys.size}
                      </Text>
                    </div>
                  </SimpleGrid>

                  <Stack gap="xs" align="center" py="xl">
                    <span className="au-icon-box">
                      <HugeiconsIcon icon={CloudServerIcon} size={18} />
                    </span>
                    <Text fw={600} size="sm">
                      Select a domain on the left to manage its DNS records
                    </Text>
                    <Text size="xs" c="dimmed" ta="center" maw={420}>
                      Or check multiple domains across any Cloudflare accounts and click{' '}
                      <strong>Batch DNS</strong> to upsert, find &amp; replace, toggle proxy, or
                      delete records in one run.
                    </Text>
                  </Stack>
                </Stack>
              ) : (
                <>
                  {/* Active Zone Header */}
                  <div
                    style={{
                      padding: '16px 20px',
                      borderBottom: '1px solid var(--au-border)',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'flex-start',
                      gap: 12,
                      flexWrap: 'wrap',
                    }}
                  >
                    <div>
                      <Group gap="xs" wrap="wrap">
                        <Text
                          fw={800}
                          fz={18}
                          className="mono"
                          style={{ cursor: 'pointer' }}
                          onClick={async () => {
                            await copyText(activeZone.name);
                            notifications.show({ message: `Copied ${activeZone.name}` });
                          }}
                        >
                          {activeZone.name}
                        </Text>
                        <span className="au-status-pill brand">{activeZone.account_name}</span>
                        <span
                          className={`au-status-pill ${
                            activeZone.paused
                              ? 'warn'
                              : activeZone.status === 'active'
                                ? 'ok'
                                : 'warn'
                          }`}
                        >
                          {activeZone.paused ? 'paused' : activeZone.status}
                        </span>
                      </Group>
                      {activeZone.name_servers?.length > 0 && (
                        <Group gap={6} mt={6}>
                          <Text size="xs" c="dimmed" fw={700}>
                            NS:
                          </Text>
                          {activeZone.name_servers.map((ns) => (
                            <Badge
                              key={ns}
                              size="xs"
                              variant="light"
                              color="gray"
                              className="mono"
                              style={{ cursor: 'pointer', textTransform: 'none' }}
                              onClick={async () => {
                                await copyText(ns);
                                notifications.show({ message: `Copied ${ns}` });
                              }}
                            >
                              {ns}
                            </Badge>
                          ))}
                        </Group>
                      )}
                    </div>

                    <Group gap="xs">
                      <Button
                        size="xs"
                        leftSection={<HugeiconsIcon icon={Add01Icon} size={14} />}
                        onClick={() => setRecordModal({ open: true, record: null })}
                      >
                        Add record
                      </Button>
                      <Button
                        size="xs"
                        variant="default"
                        onClick={() => openBatch([zoneKey(activeZone.account_id, activeZone.id)])}
                      >
                        Batch
                      </Button>
                      <ActionIcon
                        variant="default"
                        size="md"
                        loading={recordsLoading}
                        aria-label="Reload DNS records"
                        onClick={() => void loadRecords(activeZone)}
                      >
                        <HugeiconsIcon icon={RefreshIcon} size={15} />
                      </ActionIcon>
                    </Group>
                  </div>

                  {/* DNS Filter Bar */}
                  <div style={{ padding: '10px 20px', borderBottom: '1px solid var(--au-border)' }}>
                    <Group justify="space-between" gap="sm" wrap="wrap">
                      <TextInput
                        size="xs"
                        placeholder="Filter records by name, content, comment…"
                        leftSection={<HugeiconsIcon icon={Search01Icon} size={14} />}
                        value={recordSearch}
                        onChange={(e) => setRecordSearch(e.currentTarget.value)}
                        style={{ flex: 1, minWidth: 200, maxWidth: 320 }}
                      />
                      <Group gap={6} wrap="wrap">
                        <Badge
                          variant={recordTypeFilter === '' ? 'filled' : 'light'}
                          color={recordTypeFilter === '' ? 'aurora' : 'gray'}
                          style={{ cursor: 'pointer' }}
                          onClick={() => setRecordTypeFilter('')}
                        >
                          All ({records.length})
                        </Badge>
                        {Object.keys(typeCounts)
                          .sort()
                          .map((t) => (
                            <Badge
                              key={t}
                              variant={recordTypeFilter === t ? 'filled' : 'light'}
                              color={recordTypeFilter === t ? 'aurora' : 'gray'}
                              style={{ cursor: 'pointer' }}
                              onClick={() => setRecordTypeFilter(t)}
                            >
                              {t} ({typeCounts[t]})
                            </Badge>
                          ))}
                      </Group>
                    </Group>
                  </div>

                  {/* Bulk Record Actions */}
                  {selectedRecordIds.size > 0 && (
                    <Group
                      justify="space-between"
                      px="lg"
                      py="xs"
                      style={{
                        borderBottom: '1px solid var(--au-border)',
                        background: 'var(--au-accent-soft)',
                      }}
                    >
                      <Text size="xs" fw={700}>
                        {selectedRecordIds.size} record(s) selected
                      </Text>
                      <Group gap="xs">
                        <Button
                          size="compact-xs"
                          variant="default"
                          onClick={() => void handleBulkRecordsProxy(true)}
                        >
                          Proxy ON
                        </Button>
                        <Button
                          size="compact-xs"
                          variant="default"
                          onClick={() => void handleBulkRecordsProxy(false)}
                        >
                          DNS only
                        </Button>
                        <Button
                          size="compact-xs"
                          color="red"
                          variant="light"
                          onClick={() => void handleBulkDeleteRecords()}
                        >
                          Delete selected
                        </Button>
                        <Button
                          size="compact-xs"
                          variant="subtle"
                          color="gray"
                          onClick={() => setSelectedRecordIds(new Set())}
                        >
                          Clear
                        </Button>
                      </Group>
                    </Group>
                  )}

                  {/* DNS Records Table */}
                  <div className="au-table-wrap">
                    {recordsLoading ? (
                      <Stack p="md" gap="xs">
                        <Skeleton height={38} />
                        <Skeleton height={38} />
                        <Skeleton height={38} />
                      </Stack>
                    ) : recordsError ? (
                      <Alert variant="light" color="red" m="md">
                        {recordsError}
                      </Alert>
                    ) : filteredRecords.length === 0 ? (
                      <Text size="sm" c="dimmed" p="lg">
                        {records.length
                          ? 'No DNS records match your filter.'
                          : 'No DNS records in this zone yet.'}
                      </Text>
                    ) : (
                      <table className="au-table">
                        <thead>
                          <tr>
                            <th style={{ width: 34 }}>
                              <Checkbox
                                size="xs"
                                checked={allVisibleRecordsSelected}
                                aria-label="Select all records"
                                onChange={(e) => {
                                  const checked = e.currentTarget.checked;
                                  setSelectedRecordIds((prev) => {
                                    const next = new Set(prev);
                                    filteredRecords.forEach((r) =>
                                      checked ? next.add(r.id) : next.delete(r.id),
                                    );
                                    return next;
                                  });
                                }}
                              />
                            </th>
                            <th>Type</th>
                            <th>Name</th>
                            <th>Content</th>
                            <th>Proxy</th>
                            <th>TTL</th>
                            <th style={{ textAlign: 'right' }}>Actions</th>
                          </tr>
                        </thead>
                        <tbody>
                          {filteredRecords.map((r) => {
                            const { host, suffix } = shortHost(r.name, activeZone.name);
                            const proxyable = r.proxiable || CF_PROXYABLE_TYPES.has(r.type);
                            const checked = selectedRecordIds.has(r.id);
                            return (
                              <tr key={r.id}>
                                <td>
                                  <Checkbox
                                    size="xs"
                                    checked={checked}
                                    aria-label={`Select ${r.name}`}
                                    onChange={(e) => {
                                      const on = e.currentTarget.checked;
                                      setSelectedRecordIds((prev) => {
                                        const next = new Set(prev);
                                        if (on) next.add(r.id);
                                        else next.delete(r.id);
                                        return next;
                                      });
                                    }}
                                  />
                                </td>
                                <td>
                                  <span className="au-status-pill brand">{r.type}</span>
                                </td>
                                <td style={{ maxWidth: 220 }}>
                                  <Text
                                    size="xs"
                                    className="mono"
                                    truncate
                                    style={{ cursor: 'pointer' }}
                                    title={`Click to copy ${r.name}`}
                                    onClick={async () => {
                                      await copyText(r.name);
                                      notifications.show({ message: `Copied ${r.name}` });
                                    }}
                                  >
                                    <strong>{host}</strong>
                                    <span style={{ color: 'var(--au-dim)' }}>{suffix}</span>
                                  </Text>
                                </td>
                                <td style={{ maxWidth: 320 }}>
                                  <Group gap={6} wrap="nowrap">
                                    {r.priority !== undefined && r.priority !== null && (
                                      <span className="au-status-pill warn">{r.priority}</span>
                                    )}
                                    <Text
                                      size="xs"
                                      className="mono"
                                      truncate
                                      style={{ cursor: 'pointer', color: 'var(--au-muted)' }}
                                      title={r.content}
                                      onClick={async () => {
                                        await copyText(r.content);
                                        notifications.show({ message: 'Copied content' });
                                      }}
                                    >
                                      {r.content}
                                    </Text>
                                  </Group>
                                  {r.comment && (
                                    <Text size="xs" c="dimmed" truncate>
                                      {r.comment}
                                    </Text>
                                  )}
                                </td>
                                <td>
                                  {proxyable ? (
                                    <button
                                      type="button"
                                      className={`au-cf-proxy-btn ${r.proxied ? 'proxied' : 'dns-only'}`}
                                      disabled={togglingRecordId === r.id}
                                      onClick={() => void handleToggleProxy(activeZone, r)}
                                    >
                                      <HugeiconsIcon icon={CloudIcon} size={13} />
                                      <span>{r.proxied ? 'Proxied' : 'DNS only'}</span>
                                    </button>
                                  ) : (
                                    <Text size="xs" c="dimmed">
                                      DNS only
                                    </Text>
                                  )}
                                </td>
                                <td className="mono" style={{ fontSize: 12, color: 'var(--au-muted)' }}>
                                  {formatTTL(r.ttl)}
                                </td>
                                <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                                  <Group gap={4} justify="flex-end" wrap="nowrap">
                                    <Tooltip label="Edit">
                                      <ActionIcon
                                        size="sm"
                                        variant="subtle"
                                        aria-label="Edit record"
                                        onClick={() =>
                                          setRecordModal({ open: true, record: r, duplicate: false })
                                        }
                                      >
                                        <HugeiconsIcon icon={Edit02Icon} size={14} />
                                      </ActionIcon>
                                    </Tooltip>
                                    <Tooltip label="Duplicate">
                                      <ActionIcon
                                        size="sm"
                                        variant="subtle"
                                        aria-label="Duplicate record"
                                        onClick={() =>
                                          setRecordModal({ open: true, record: r, duplicate: true })
                                        }
                                      >
                                        <HugeiconsIcon icon={Copy01Icon} size={14} />
                                      </ActionIcon>
                                    </Tooltip>
                                    <Tooltip label="Delete">
                                      <ActionIcon
                                        size="sm"
                                        variant="subtle"
                                        color="red"
                                        aria-label="Delete record"
                                        onClick={() => void handleDeleteRecord(activeZone, r)}
                                      >
                                        <HugeiconsIcon icon={Delete02Icon} size={14} />
                                      </ActionIcon>
                                    </Tooltip>
                                  </Group>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    )}
                  </div>
                </>
              )}
            </div>
          </Box>
        </>
      )}

      <AccountsManagerModal
        opened={mgrOpen}
        onClose={() => setMgrOpen(false)}
        accounts={accounts}
        zoneCounts={zoneCounts}
        onAddNew={() => {
          setMgrOpen(false);
          setEditingAccount(null);
          setAccFormOpen(true);
        }}
        onEdit={(acc) => {
          setMgrOpen(false);
          setEditingAccount(acc);
          setAccFormOpen(true);
        }}
        onChanged={() => void loadZones()}
      />

      <AccountFormModal
        opened={accFormOpen}
        onClose={() => setAccFormOpen(false)}
        editing={editingAccount}
        onSaved={() => void loadZones()}
      />

      <RecordModal
        opened={recordModal.open}
        onClose={() => setRecordModal({ open: false, record: null })}
        zone={activeZone}
        record={recordModal.record}
        duplicate={recordModal.duplicate}
        onSaved={(rec, isEdit) => {
          setRecords((prev) =>
            isEdit ? prev.map((r) => (r.id === rec.id ? rec : r)) : [...prev, rec],
          );
        }}
      />

      <BatchModal
        opened={batchOpen}
        onClose={() => setBatchOpen(false)}
        allZones={zones}
        initialKeys={batchPresetKeys}
        onCompleted={(touchedKeys) => {
          if (activeZone && touchedKeys.includes(zoneKey(activeZone.account_id, activeZone.id))) {
            void loadRecords(activeZone);
          }
        }}
      />
    </Stack>
  );
}
