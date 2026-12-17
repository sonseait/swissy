import { useEffect, useState } from 'react';
import {
  Alert,
  Button,
  Group,
  Modal,
  NumberInput,
  Select,
  Stack,
  Switch,
  Text,
  Textarea,
  TextInput,
} from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { api, type CloudflareDNSRecord, type CloudflareZone } from '@/lib/api';
import {
  CF_PLACEHOLDERS,
  CF_PRIORITY_TYPES,
  CF_PROXYABLE_TYPES,
  CF_RECORD_TYPES,
  CF_TTL_OPTIONS,
  expandNamePreview,
  shortHost,
} from './helpers';

interface RecordModalProps {
  opened: boolean;
  onClose: () => void;
  zone: CloudflareZone | null;
  record: CloudflareDNSRecord | null;
  duplicate?: boolean;
  onSaved: (rec: CloudflareDNSRecord, isEdit: boolean) => void;
}

export function RecordModal({
  opened,
  onClose,
  zone,
  record,
  duplicate,
  onSaved,
}: RecordModalProps) {
  const isEdit = Boolean(record && record.id && !duplicate);
  const [type, setType] = useState('A');
  const [name, setName] = useState('@');
  const [content, setContent] = useState('');
  const [ttl, setTtl] = useState('1');
  const [proxied, setProxied] = useState(true);
  const [priority, setPriority] = useState<number | string>(10);
  const [comment, setComment] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!opened || !zone) return;
    const initType = record?.type || 'A';
    setType(initType);
    setName(record ? shortHost(record.name, zone.name).host : '@');
    setContent(record?.content || '');
    setTtl(String(record?.ttl || 1));
    setProxied(record ? Boolean(record.proxied) : CF_PROXYABLE_TYPES.has(initType));
    setPriority(record?.priority ?? 10);
    setComment(record?.comment || '');
    setError('');
  }, [opened, zone, record]);

  if (!zone) return null;

  const proxyable = CF_PROXYABLE_TYPES.has(type);
  const hasPriority = CF_PRIORITY_TYPES.has(type);

  const handleSave = async () => {
    if (!content.trim()) {
      setError('Content is required.');
      return;
    }
    setSaving(true);
    setError('');

    const payload: Record<string, unknown> = {
      type,
      name: expandNamePreview(name || '@', zone.name),
      content: content.trim(),
      ttl: proxyable && proxied ? 1 : parseInt(ttl, 10) || 1,
      comment: comment.trim(),
    };
    if (proxyable) payload.proxied = proxied;
    if (hasPriority) payload.priority = Number(priority) || 0;

    try {
      if (isEdit && record) {
        const updated = await api<CloudflareDNSRecord>(
          `/api/cloudflare/accounts/${encodeURIComponent(zone.account_id)}/zones/${encodeURIComponent(zone.id)}/records/${encodeURIComponent(record.id)}`,
          { method: 'PATCH', body: JSON.stringify(payload) },
        );
        notifications.show({ message: 'DNS record updated' });
        onSaved(updated, true);
      } else {
        const created = await api<CloudflareDNSRecord>(
          `/api/cloudflare/accounts/${encodeURIComponent(zone.account_id)}/zones/${encodeURIComponent(zone.id)}/records`,
          { method: 'POST', body: JSON.stringify(payload) },
        );
        notifications.show({ message: 'DNS record created' });
        onSaved(created, false);
      }
      onClose();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      opened={opened}
      onClose={onClose}
      title={
        <Group gap="xs">
          <span>{isEdit ? 'Edit DNS record' : 'Add DNS record'}</span>
          <Text size="sm" c="dimmed" className="mono">
            {zone.name}
          </Text>
        </Group>
      }
      size="lg"
    >
      <Stack gap="md">
        <Group grow align="flex-start">
          <Select
            label="Type"
            data={[...CF_RECORD_TYPES]}
            value={type}
            onChange={(v) => {
              const next = v || 'A';
              setType(next);
              setProxied(CF_PROXYABLE_TYPES.has(next));
            }}
            style={{ maxWidth: 140 }}
          />
          <TextInput
            label="Name (@ for root)"
            placeholder="@ or www"
            className="mono"
            value={name}
            onChange={(e) => setName(e.currentTarget.value)}
            description={`→ ${expandNamePreview(name, zone.name)}`}
          />
        </Group>

        <Textarea
          label="Content"
          placeholder={CF_PLACEHOLDERS[type] || ''}
          minRows={2}
          autosize
          className="mono"
          value={content}
          onChange={(e) => setContent(e.currentTarget.value)}
        />

        <Group grow align="flex-end">
          {hasPriority && (
            <NumberInput
              label="Priority"
              min={0}
              max={65535}
              value={priority}
              onChange={setPriority}
            />
          )}
          <Select
            label="TTL"
            data={CF_TTL_OPTIONS}
            value={proxyable && proxied ? '1' : ttl}
            onChange={(v) => setTtl(v || '1')}
            disabled={proxyable && proxied}
          />
          {proxyable && (
            <Switch
              label={proxied ? 'Proxied (Orange Cloud)' : 'DNS only'}
              checked={proxied}
              onChange={(e) => setProxied(e.currentTarget.checked)}
              color="orange"
              pb={8}
            />
          )}
        </Group>

        <TextInput
          label="Comment (optional)"
          placeholder="Notes about this record…"
          value={comment}
          onChange={(e) => setComment(e.currentTarget.value)}
        />

        {error && (
          <Alert variant="light" color="red">
            {error}
          </Alert>
        )}

        <Group justify="flex-end" mt="xs">
          <Button variant="default" onClick={onClose}>
            Cancel
          </Button>
          <Button loading={saving} onClick={() => void handleSave()}>
            {isEdit ? 'Save record' : 'Create record'}
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}
