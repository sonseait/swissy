import { useEffect, useState } from 'react';
import {
  ActionIcon,
  Alert,
  Badge,
  Button,
  Checkbox,
  Collapse,
  Group,
  Modal,
  NumberInput,
  ScrollArea,
  SegmentedControl,
  Select,
  Stack,
  Tabs,
  Text,
  TextInput,
} from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { HugeiconsIcon } from '@hugeicons/react';
import { Add01Icon, Cancel01Icon } from '@hugeicons/core-free-icons';
import {
  api,
  type CloudflareBatchResponse,
  type CloudflareZone,
} from '@/lib/api';
import {
  accountColor,
  CF_PLACEHOLDERS,
  CF_PRIORITY_TYPES,
  CF_PROXYABLE_TYPES,
  CF_RECORD_TYPES,
  CF_TTL_OPTIONS,
  zoneKey,
} from './helpers';

interface BatchRow {
  type: string;
  name: string;
  content: string;
  ttl: string;
  proxied: boolean;
  priority: number;
}

interface BatchModalProps {
  opened: boolean;
  onClose: () => void;
  allZones: CloudflareZone[];
  initialKeys: string[];
  onCompleted: (touchedKeys: string[]) => void;
}

export function BatchModal({
  opened,
  onClose,
  allZones,
  initialKeys,
  onCompleted,
}: BatchModalProps) {
  const [targetKeys, setTargetKeys] = useState<Set<string>>(() => new Set());
  const [pickerOpen, setPickerOpen] = useState(false);
  const [mode, setMode] = useState<'upsert' | 'find_replace' | 'set_proxy' | 'delete'>('upsert');
  const [addStrategy, setAddStrategy] = useState<'upsert' | 'create'>('upsert');

  const [rows, setRows] = useState<BatchRow[]>([
    { type: 'A', name: '@', content: '', ttl: '1', proxied: true, priority: 10 },
  ]);

  // Find & Replace / Proxy / Delete filters
  const [filterType, setFilterType] = useState('');
  const [filterName, setFilterName] = useState('');
  const [filterContent, setFilterContent] = useState('');
  const [filterMatch, setFilterMatch] = useState<'exact' | 'contains'>('exact');
  const [newContent, setNewContent] = useState('');
  const [replaceMode, setReplaceMode] = useState<'full' | 'substring'>('full');
  const [newTtl, setNewTtl] = useState('0');
  const [newProxy, setNewProxy] = useState<string>('');
  const [proxyTargetState, setProxyTargetState] = useState<'true' | 'false'>('true');

  const [running, setRunning] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<CloudflareBatchResponse | null>(null);

  useEffect(() => {
    if (!opened) return;
    setTargetKeys(new Set(initialKeys.length ? initialKeys : allZones.map((z) => zoneKey(z.account_id, z.id))));
    setResult(null);
    setError('');
  }, [opened, initialKeys, allZones]);

  const targets = allZones.filter((z) => targetKeys.has(zoneKey(z.account_id, z.id)));
  const allAccIds = [...new Set(allZones.map((z) => z.account_id))];
  const groupedZones = allAccIds.map((aid) => {
    const zs = allZones.filter((z) => z.account_id === aid);
    return { accountId: aid, accountName: zs[0]?.account_name || aid, zones: zs };
  });

  const execute = async (dryRun: boolean) => {
    setError('');
    if (!targets.length) {
      setError('Select at least one target domain.');
      return;
    }

    const effectiveMode = mode === 'upsert' ? addStrategy : mode;
    const payload: Record<string, unknown> = {
      mode: effectiveMode,
      dry_run: dryRun,
      targets: targets.map((z) => ({
        account_id: z.account_id,
        zone_id: z.id,
        zone_name: z.name,
      })),
    };

    if (mode === 'upsert') {
      for (const r of rows) {
        if (!r.content.trim()) {
          setError('Every record row requires content.');
          return;
        }
      }
      payload.records = rows.map((r) => {
        const spec: Record<string, unknown> = {
          type: r.type,
          name: r.name.trim() || '@',
          content: r.content.trim(),
          ttl: parseInt(r.ttl, 10) || 1,
        };
        if (CF_PROXYABLE_TYPES.has(r.type)) {
          spec.proxied = r.proxied;
          if (r.proxied) spec.ttl = 1;
        }
        if (CF_PRIORITY_TYPES.has(r.type)) spec.priority = r.priority;
        return spec;
      });
    } else if (mode === 'find_replace') {
      payload.filter = {
        type: filterType,
        name: filterName.trim(),
        content: filterContent.trim(),
        content_match: filterMatch,
      };
      const rep: Record<string, unknown> = {
        content: newContent.trim(),
        replace_mode: replaceMode,
        ttl: parseInt(newTtl, 10) || 0,
      };
      if (newProxy === 'true') rep.proxied = true;
      else if (newProxy === 'false') rep.proxied = false;
      payload.replace = rep;
    } else if (mode === 'set_proxy') {
      payload.filter = {
        type: filterType,
        name: filterName.trim(),
        content: filterContent.trim(),
        content_match: 'contains',
      };
      payload.replace = { proxied: proxyTargetState === 'true' };
    } else if (mode === 'delete') {
      if (!dryRun) {
        const ok = window.confirm(
          `Delete matching DNS records across ${targets.length} domain${targets.length === 1 ? '' : 's'}? This cannot be undone.`,
        );
        if (!ok) return;
      }
      payload.filter = {
        type: filterType,
        name: filterName.trim(),
        content: filterContent.trim(),
        content_match: filterMatch,
      };
    }

    setRunning(true);
    try {
      const res = await api<CloudflareBatchResponse>('/api/cloudflare/batch', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      setResult(res);
      if (!dryRun) {
        notifications.show({
          message: `Batch finished: ${res.summary.created} created, ${res.summary.updated} updated, ${res.summary.deleted} deleted`,
        });
        onCompleted(targets.map((z) => zoneKey(z.account_id, z.id)));
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setRunning(false);
    }
  };

  return (
    <Modal
      opened={opened}
      onClose={onClose}
      title="Batch DNS operations"
      size="90%"
      styles={{ content: { maxWidth: 1020 } }}
    >
      <Stack gap="md">
        <Group justify="space-between" wrap="wrap">
          <Group gap="xs">
            <span className="au-status-pill brand">
              {targets.length} domain{targets.length === 1 ? '' : 's'} selected
            </span>
            <Text size="xs" c="dimmed">
              across {new Set(targets.map((t) => t.account_id)).size} account(s)
            </Text>
          </Group>
          <Button size="xs" variant="default" onClick={() => setPickerOpen((o) => !o)}>
            {pickerOpen ? 'Hide domain picker' : 'Choose domains'}
          </Button>
        </Group>

        <Collapse expanded={pickerOpen}>
          <div className="au-card" style={{ padding: '12px 14px' }}>
            <Group gap="xs" mb="sm">
              <Button
                size="compact-xs"
                variant="subtle"
                onClick={() =>
                  setTargetKeys(new Set(allZones.map((z) => zoneKey(z.account_id, z.id))))
                }
              >
                Select all ({allZones.length})
              </Button>
              <Button
                size="compact-xs"
                variant="subtle"
                color="gray"
                onClick={() => setTargetKeys(new Set())}
              >
                Clear
              </Button>
            </Group>
            <ScrollArea.Autosize mah={180}>
              <Stack gap="sm">
                {groupedZones.map((g) => (
                  <div key={g.accountId}>
                    <Group gap="xs" mb={6}>
                      <span
                        style={{
                          width: 8,
                          height: 8,
                          borderRadius: '50%',
                          background: accountColor(g.accountId, allAccIds),
                        }}
                      />
                      <Text size="xs" fw={700}>
                        {g.accountName}
                      </Text>
                    </Group>
                    <Group gap={6}>
                      {g.zones.map((z) => {
                        const k = zoneKey(z.account_id, z.id);
                        const on = targetKeys.has(k);
                        return (
                          <Badge
                            key={k}
                            variant={on ? 'filled' : 'light'}
                            color={on ? 'aurora' : 'gray'}
                            style={{ cursor: 'pointer', textTransform: 'none' }}
                            className="mono"
                            onClick={() =>
                              setTargetKeys((prev) => {
                                const next = new Set(prev);
                                if (next.has(k)) next.delete(k);
                                else next.add(k);
                                return next;
                              })
                            }
                          >
                            {z.name}
                          </Badge>
                        );
                      })}
                    </Group>
                  </div>
                ))}
              </Stack>
            </ScrollArea.Autosize>
          </div>
        </Collapse>

        <Tabs
          value={mode}
          onChange={(v) => {
            setMode((v as typeof mode) || 'upsert');
            setResult(null);
            setError('');
          }}
        >
          <Tabs.List mb="md">
            <Tabs.Tab value="upsert">Upsert / Add</Tabs.Tab>
            <Tabs.Tab value="find_replace">Find &amp; Replace</Tabs.Tab>
            <Tabs.Tab value="set_proxy">Proxy Toggle</Tabs.Tab>
            <Tabs.Tab value="delete">Batch Delete</Tabs.Tab>
          </Tabs.List>

          <Tabs.Panel value="upsert">
            <Stack gap="sm">
              <Group justify="space-between" wrap="wrap">
                <SegmentedControl
                  size="xs"
                  value={addStrategy}
                  onChange={(v) => setAddStrategy(v as 'upsert' | 'create')}
                  data={[
                    { label: 'Upsert (update if exists, else create)', value: 'upsert' },
                    { label: 'Create new (always add)', value: 'create' },
                  ]}
                />
                <Text size="xs" c="dimmed">
                  Supports <code className="mono">@</code> for root and{' '}
                  <code className="mono">{'{{domain}}'}</code> in content.
                </Text>
              </Group>

              {rows.map((r, idx) => {
                const proxyable = CF_PROXYABLE_TYPES.has(r.type);
                const hasPrio = CF_PRIORITY_TYPES.has(r.type);
                return (
                  <Group key={idx} gap="xs" align="center" wrap="wrap">
                    <Select
                      size="xs"
                      w={96}
                      data={[...CF_RECORD_TYPES]}
                      value={r.type}
                      onChange={(v) => {
                        const nt = v || 'A';
                        setRows((prev) =>
                          prev.map((row, i) =>
                            i === idx
                              ? { ...row, type: nt, proxied: CF_PROXYABLE_TYPES.has(nt) }
                              : row,
                          ),
                        );
                      }}
                    />
                    <TextInput
                      size="xs"
                      w={140}
                      placeholder="@ or www"
                      className="mono"
                      value={r.name}
                      onChange={(e) => {
                        const val = e.currentTarget.value;
                        setRows((prev) =>
                          prev.map((row, i) => (i === idx ? { ...row, name: val } : row)),
                        );
                      }}
                    />
                    <TextInput
                      size="xs"
                      style={{ flex: 1, minWidth: 200 }}
                      placeholder={CF_PLACEHOLDERS[r.type] || 'Content'}
                      className="mono"
                      value={r.content}
                      onChange={(e) => {
                        const val = e.currentTarget.value;
                        setRows((prev) =>
                          prev.map((row, i) => (i === idx ? { ...row, content: val } : row)),
                        );
                      }}
                    />
                    {hasPrio && (
                      <NumberInput
                        size="xs"
                        w={76}
                        min={0}
                        max={65535}
                        value={r.priority}
                        onChange={(v) =>
                          setRows((prev) =>
                            prev.map((row, i) =>
                              i === idx ? { ...row, priority: Number(v) || 0 } : row,
                            ),
                          )
                        }
                      />
                    )}
                    <Select
                      size="xs"
                      w={104}
                      data={CF_TTL_OPTIONS}
                      value={proxyable && r.proxied ? '1' : r.ttl}
                      disabled={proxyable && r.proxied}
                      onChange={(v) =>
                        setRows((prev) =>
                          prev.map((row, i) => (i === idx ? { ...row, ttl: v || '1' } : row)),
                        )
                      }
                    />
                    <Checkbox
                      size="xs"
                      label="Proxy"
                      disabled={!proxyable}
                      checked={proxyable && r.proxied}
                      onChange={(e) => {
                        const checked = e.currentTarget.checked;
                        setRows((prev) =>
                          prev.map((row, i) =>
                            i === idx ? { ...row, proxied: checked, ttl: checked ? '1' : row.ttl } : row,
                          ),
                        );
                      }}
                    />
                    <ActionIcon
                      variant="subtle"
                      color="red"
                      size="sm"
                      disabled={rows.length === 1}
                      aria-label="Remove row"
                      onClick={() => setRows((prev) => prev.filter((_, i) => i !== idx))}
                    >
                      <HugeiconsIcon icon={Cancel01Icon} size={14} />
                    </ActionIcon>
                  </Group>
                );
              })}

              <div>
                <Button
                  size="xs"
                  variant="default"
                  leftSection={<HugeiconsIcon icon={Add01Icon} size={14} />}
                  onClick={() =>
                    setRows((prev) => [
                      ...prev,
                      { type: 'A', name: 'www', content: '', ttl: '1', proxied: true, priority: 10 },
                    ])
                  }
                >
                  Add record row
                </Button>
              </div>
            </Stack>
          </Tabs.Panel>

          <Tabs.Panel value="find_replace">
            <Stack gap="sm">
              <Group grow align="flex-start">
                <Select
                  label="Match record type"
                  data={[{ value: '', label: 'Any type' }, ...CF_RECORD_TYPES.map((t) => ({ value: t, label: t }))]}
                  value={filterType}
                  onChange={(v) => setFilterType(v || '')}
                />
                <TextInput
                  label="Match name (optional)"
                  placeholder="@ or www"
                  className="mono"
                  value={filterName}
                  onChange={(e) => setFilterName(e.currentTarget.value)}
                />
                <TextInput
                  label="Match current content"
                  placeholder="e.g. 192.0.2.10"
                  className="mono"
                  value={filterContent}
                  onChange={(e) => setFilterContent(e.currentTarget.value)}
                />
                <Select
                  label="Match mode"
                  data={[
                    { value: 'exact', label: 'Exact' },
                    { value: 'contains', label: 'Contains' },
                  ]}
                  value={filterMatch}
                  onChange={(v) => setFilterMatch((v as 'exact' | 'contains') || 'exact')}
                />
              </Group>

              <Group grow align="flex-start">
                <TextInput
                  label="New content (optional)"
                  placeholder="198.51.100.20 or {{domain}}"
                  className="mono"
                  value={newContent}
                  onChange={(e) => setNewContent(e.currentTarget.value)}
                />
                <Select
                  label="Replace mode"
                  data={[
                    { value: 'full', label: 'Full content' },
                    { value: 'substring', label: 'Substring only' },
                  ]}
                  value={replaceMode}
                  onChange={(v) => setReplaceMode((v as 'full' | 'substring') || 'full')}
                />
                <Select
                  label="New TTL"
                  data={[{ value: '0', label: 'Keep unchanged' }, ...CF_TTL_OPTIONS]}
                  value={newTtl}
                  onChange={(v) => setNewTtl(v || '0')}
                />
                <Select
                  label="New proxy state"
                  data={[
                    { value: '', label: 'Keep unchanged' },
                    { value: 'true', label: 'Proxied (Orange)' },
                    { value: 'false', label: 'DNS only' },
                  ]}
                  value={newProxy}
                  onChange={(v) => setNewProxy(v || '')}
                />
              </Group>
            </Stack>
          </Tabs.Panel>

          <Tabs.Panel value="set_proxy">
            <Group grow align="flex-start">
              <Select
                label="Target proxy state"
                data={[
                  { value: 'true', label: 'Enable Proxy (Orange Cloud)' },
                  { value: 'false', label: 'Disable Proxy (DNS Only)' },
                ]}
                value={proxyTargetState}
                onChange={(v) => setProxyTargetState((v as 'true' | 'false') || 'true')}
              />
              <Select
                label="Record type"
                data={[
                  { value: '', label: 'All proxyable (A, AAAA, CNAME)' },
                  { value: 'A', label: 'A' },
                  { value: 'AAAA', label: 'AAAA' },
                  { value: 'CNAME', label: 'CNAME' },
                ]}
                value={filterType}
                onChange={(v) => setFilterType(v || '')}
              />
              <TextInput
                label="Name filter (optional)"
                placeholder="@ or www"
                className="mono"
                value={filterName}
                onChange={(e) => setFilterName(e.currentTarget.value)}
              />
              <TextInput
                label="Content contains (optional)"
                placeholder="optional IP or target"
                className="mono"
                value={filterContent}
                onChange={(e) => setFilterContent(e.currentTarget.value)}
              />
            </Group>
          </Tabs.Panel>

          <Tabs.Panel value="delete">
            <Stack gap="sm">
              <Alert variant="light" color="red">
                Run <strong>Preview (Dry Run)</strong> first to inspect every matching record before
                deleting.
              </Alert>
              <Group grow align="flex-start">
                <Select
                  label="Record type"
                  data={[{ value: '', label: 'Any type' }, ...CF_RECORD_TYPES.map((t) => ({ value: t, label: t }))]}
                  value={filterType}
                  onChange={(v) => setFilterType(v || '')}
                />
                <TextInput
                  label="Name (optional)"
                  placeholder="@ or _acme-challenge"
                  className="mono"
                  value={filterName}
                  onChange={(e) => setFilterName(e.currentTarget.value)}
                />
                <TextInput
                  label="Content (optional)"
                  placeholder="Exact or partial value"
                  className="mono"
                  value={filterContent}
                  onChange={(e) => setFilterContent(e.currentTarget.value)}
                />
                <Select
                  label="Match mode"
                  data={[
                    { value: 'exact', label: 'Exact' },
                    { value: 'contains', label: 'Contains' },
                  ]}
                  value={filterMatch}
                  onChange={(v) => setFilterMatch((v as 'exact' | 'contains') || 'exact')}
                />
              </Group>
            </Stack>
          </Tabs.Panel>
        </Tabs>

        {error && (
          <Alert variant="light" color="red">
            {error}
          </Alert>
        )}

        {result && (
          <div className="au-card" style={{ overflow: 'hidden' }}>
            <Group justify="space-between" p="sm" px="md" style={{ borderBottom: '1px solid var(--au-border)' }}>
              <Text fw={700} size="sm">
                {result.dry_run ? 'Dry-run preview' : 'Execution results'}
              </Text>
              <Group gap={6}>
                {result.summary.created > 0 && (
                  <span className="au-status-pill ok">
                    {result.dry_run ? 'Will create' : 'Created'}: {result.summary.created}
                  </span>
                )}
                {result.summary.updated > 0 && (
                  <span className="au-status-pill brand">
                    {result.dry_run ? 'Will update' : 'Updated'}: {result.summary.updated}
                  </span>
                )}
                {result.summary.deleted > 0 && (
                  <span className="au-status-pill danger">
                    {result.dry_run ? 'Will delete' : 'Deleted'}: {result.summary.deleted}
                  </span>
                )}
                {result.summary.skipped > 0 && (
                  <span className="au-status-pill warn">Skipped: {result.summary.skipped}</span>
                )}
                {result.summary.failed > 0 && (
                  <span className="au-status-pill danger">Failed: {result.summary.failed}</span>
                )}
              </Group>
            </Group>
            <ScrollArea.Autosize mah={250}>
              <table className="au-table">
                <thead>
                  <tr>
                    <th>Domain</th>
                    <th>Action</th>
                    <th>Record</th>
                    <th>Change</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {result.results.map((r, i) => {
                    const pillKind =
                      r.status === 'error' || r.action === 'delete'
                        ? 'danger'
                        : r.action === 'create'
                          ? 'ok'
                          : r.action === 'update'
                            ? 'brand'
                            : 'warn';
                    return (
                      <tr key={i}>
                        <td>
                          <Text size="xs" fw={700} className="mono">
                            {r.zone_name || r.zone_id}
                          </Text>
                          <Text size="xs" c="dimmed">
                            {r.account_name}
                          </Text>
                        </td>
                        <td>
                          <span className={`au-status-pill ${pillKind}`}>
                            {r.status === 'error' ? 'ERROR' : r.action}
                          </span>
                        </td>
                        <td className="mono" style={{ fontSize: 12 }}>
                          {r.type ? `${r.type} ${r.name || ''}` : '—'}
                        </td>
                        <td className="mono" style={{ fontSize: 12, maxWidth: 280, wordBreak: 'break-all' }}>
                          {r.before_content && r.after_content && r.before_content !== r.after_content
                            ? `${r.before_content} → ${r.after_content}`
                            : r.after_content || r.before_content || '—'}
                        </td>
                        <td>
                          <Text size="xs" c={r.status === 'error' ? 'red' : 'dimmed'}>
                            {r.message || r.status}
                          </Text>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </ScrollArea.Autosize>
          </div>
        )}

        <Group justify="flex-end" mt="xs">
          <Button variant="default" onClick={onClose}>
            Close
          </Button>
          <Button variant="default" loading={running} onClick={() => void execute(true)}>
            Preview (Dry Run)
          </Button>
          <Button
            color={mode === 'delete' ? 'red' : 'aurora'}
            loading={running}
            onClick={() => void execute(false)}
          >
            Run Batch
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}
