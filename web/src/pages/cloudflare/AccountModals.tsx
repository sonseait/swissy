import { useEffect, useState } from 'react';
import {
  Alert,
  Button,
  Group,
  Modal,
  PasswordInput,
  SegmentedControl,
  Stack,
  Text,
  TextInput,
} from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { HugeiconsIcon } from '@hugeicons/react';
import {
  Add01Icon,
  CheckmarkCircle02Icon,
  Delete02Icon,
  Edit02Icon,
  ShieldKeyIcon,
} from '@hugeicons/core-free-icons';
import { api, type CloudflareAccount } from '@/lib/api';
import { accountColor } from './helpers';

interface AccountsManagerModalProps {
  opened: boolean;
  onClose: () => void;
  accounts: CloudflareAccount[];
  zoneCounts: Record<string, number>;
  onAddNew: () => void;
  onEdit: (acc: CloudflareAccount) => void;
  onChanged: () => void;
}

export function AccountsManagerModal({
  opened,
  onClose,
  accounts,
  zoneCounts,
  onAddNew,
  onEdit,
  onChanged,
}: AccountsManagerModalProps) {
  const [testingId, setTestingId] = useState<string | null>(null);
  const allIds = accounts.map((a) => a.public_id);

  const handleTest = async (acc: CloudflareAccount) => {
    setTestingId(acc.public_id);
    try {
      const res = await api<{ ok: boolean; zone_count: number }>('/api/cloudflare/accounts/test', {
        method: 'POST',
        body: JSON.stringify({ public_id: acc.public_id }),
      });
      notifications.show({
        color: 'teal',
        message: `${acc.name}: Connected (${res.zone_count} zones)`,
      });
    } catch (err) {
      notifications.show({ color: 'red', message: `${acc.name}: ${(err as Error).message}` });
    } finally {
      setTestingId(null);
    }
  };

  const handleDelete = async (acc: CloudflareAccount) => {
    if (
      !window.confirm(
        `Remove Cloudflare account "${acc.name}" from Swissy? Your Cloudflare domains are not affected.`,
      )
    ) {
      return;
    }
    try {
      await api(`/api/cloudflare/accounts/${encodeURIComponent(acc.public_id)}`, {
        method: 'DELETE',
      });
      notifications.show({ message: `Removed ${acc.name}` });
      onChanged();
    } catch (err) {
      notifications.show({ color: 'red', message: (err as Error).message });
    }
  };

  return (
    <Modal opened={opened} onClose={onClose} title="Cloudflare accounts" size="lg">
      <Stack gap="md">
        <Group justify="space-between">
          <Text size="sm" c="dimmed">
            Connect multiple Cloudflare API Tokens or Global API Keys.
          </Text>
          <Button
            size="xs"
            leftSection={<HugeiconsIcon icon={Add01Icon} size={14} />}
            onClick={onAddNew}
          >
            Add account
          </Button>
        </Group>

        {accounts.length === 0 ? (
          <Text size="sm" c="dimmed" py="md">
            No Cloudflare accounts connected yet.
          </Text>
        ) : (
          <Stack gap="xs">
            {accounts.map((acc) => {
              const color = accountColor(acc.public_id, allIds);
              const count = zoneCounts[acc.public_id] || 0;
              return (
                <div
                  key={acc.public_id}
                  className="au-card"
                  style={{ padding: '12px 14px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}
                >
                  <div style={{ minWidth: 0 }}>
                    <Group gap="xs" wrap="wrap">
                      <span
                        style={{
                          width: 9,
                          height: 9,
                          borderRadius: '50%',
                          background: color,
                          display: 'inline-block',
                        }}
                      />
                      <Text fw={700} size="sm">
                        {acc.name}
                      </Text>
                      <span className="au-status-pill brand">
                        {acc.auth_type === 'global_key' ? 'Global Key' : 'API Token'}
                      </span>
                    </Group>
                    <Text size="xs" c="dimmed" className="mono" mt={4}>
                      {acc.email ? `${acc.email} · ` : ''}
                      {acc.secret_hint} · {count} domain{count === 1 ? '' : 's'}
                    </Text>
                  </div>
                  <Group gap="xs" wrap="nowrap">
                    <Button
                      size="xs"
                      variant="default"
                      loading={testingId === acc.public_id}
                      onClick={() => void handleTest(acc)}
                    >
                      Test
                    </Button>
                    <Button
                      size="xs"
                      variant="default"
                      leftSection={<HugeiconsIcon icon={Edit02Icon} size={13} />}
                      onClick={() => onEdit(acc)}
                    >
                      Edit
                    </Button>
                    <Button
                      size="xs"
                      variant="subtle"
                      color="red"
                      leftSection={<HugeiconsIcon icon={Delete02Icon} size={13} />}
                      onClick={() => void handleDelete(acc)}
                    >
                      Remove
                    </Button>
                  </Group>
                </div>
              );
            })}
          </Stack>
        )}

        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>
            Close
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}

interface AccountFormModalProps {
  opened: boolean;
  onClose: () => void;
  editing: CloudflareAccount | null;
  onSaved: () => void;
}

export function AccountFormModal({ opened, onClose, editing, onSaved }: AccountFormModalProps) {
  const [name, setName] = useState('');
  const [authType, setAuthType] = useState<'token' | 'global_key'>('token');
  const [email, setEmail] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [status, setStatus] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [testing, setTesting] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!opened) return;
    setName(editing?.name || '');
    setAuthType(editing?.auth_type || 'token');
    setEmail(editing?.email || '');
    setApiKey('');
    setStatus(null);
  }, [opened, editing]);

  const handleTest = async () => {
    setTesting(true);
    setStatus(null);
    try {
      const payload: Record<string, string> = {
        auth_type: authType,
        email: email.trim(),
        api_key: apiKey.trim(),
      };
      if (editing) payload.public_id = editing.public_id;
      const res = await api<{ ok: boolean; zone_count: number }>('/api/cloudflare/accounts/test', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      setStatus({
        kind: 'ok',
        text: `Connected! ${res.zone_count} domain${res.zone_count === 1 ? '' : 's'} accessible.`,
      });
    } catch (err) {
      setStatus({ kind: 'err', text: (err as Error).message });
    } finally {
      setTesting(false);
    }
  };

  const handleSave = async () => {
    if (!name.trim()) {
      setStatus({ kind: 'err', text: 'Account label is required.' });
      return;
    }
    if (!editing && !apiKey.trim()) {
      setStatus({ kind: 'err', text: 'API Token / Key is required.' });
      return;
    }
    if (authType === 'global_key' && !email.trim()) {
      setStatus({ kind: 'err', text: 'Email is required for Global API Key.' });
      return;
    }
    setSaving(true);
    setStatus(null);
    try {
      if (editing) {
        await api(`/api/cloudflare/accounts/${encodeURIComponent(editing.public_id)}`, {
          method: 'PUT',
          body: JSON.stringify({
            name: name.trim(),
            auth_type: authType,
            email: email.trim(),
            api_key: apiKey.trim(),
          }),
        });
        notifications.show({ message: `Updated ${name.trim()}` });
      } else {
        const res = await api<{ zone_count: number }>('/api/cloudflare/accounts', {
          method: 'POST',
          body: JSON.stringify({
            name: name.trim(),
            auth_type: authType,
            email: email.trim(),
            api_key: apiKey.trim(),
          }),
        });
        notifications.show({
          message: `Added ${name.trim()} (${res.zone_count} domains)`,
        });
      }
      onClose();
      onSaved();
    } catch (err) {
      setStatus({ kind: 'err', text: (err as Error).message });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      opened={opened}
      onClose={onClose}
      title={editing ? 'Edit Cloudflare account' : 'Add Cloudflare account'}
      size="md"
    >
      <Stack gap="md">
        <TextInput
          label="Account label"
          placeholder="e.g. Personal, Production, Client A"
          required
          value={name}
          onChange={(e) => setName(e.currentTarget.value)}
        />

        <div>
          <Text size="xs" fw={600} mb={6}>
            Authentication method
          </Text>
          <SegmentedControl
            fullWidth
            value={authType}
            onChange={(v) => setAuthType(v as 'token' | 'global_key')}
            data={[
              { label: 'API Token (Recommended)', value: 'token' },
              { label: 'Global API Key', value: 'global_key' },
            ]}
          />
        </div>

        {authType === 'global_key' && (
          <TextInput
            label="Cloudflare account email"
            placeholder="you@example.com"
            required
            value={email}
            onChange={(e) => setEmail(e.currentTarget.value)}
          />
        )}

        <PasswordInput
          label={authType === 'global_key' ? 'Global API Key' : 'API Token'}
          placeholder={
            editing
              ? `Leave blank to keep ${editing.secret_hint}`
              : 'Paste your Cloudflare token or key'
          }
          required={!editing}
          value={apiKey}
          onChange={(e) => setApiKey(e.currentTarget.value)}
        />

        <Alert
          variant="light"
          color="aurora"
          icon={<HugeiconsIcon icon={ShieldKeyIcon} size={16} />}
        >
          Recommended token permissions: <strong>Zone:Read</strong> and <strong>DNS:Edit</strong>{' '}
          across all zones you want to manage.
        </Alert>

        {status && (
          <Alert
            variant="light"
            color={status.kind === 'ok' ? 'teal' : 'red'}
            icon={
              status.kind === 'ok' ? (
                <HugeiconsIcon icon={CheckmarkCircle02Icon} size={16} />
              ) : undefined
            }
          >
            {status.text}
          </Alert>
        )}

        <Group justify="space-between" mt="xs">
          <Button variant="default" loading={testing} onClick={() => void handleTest()}>
            Test connection
          </Button>
          <Group gap="xs">
            <Button variant="default" onClick={onClose}>
              Cancel
            </Button>
            <Button loading={saving} onClick={() => void handleSave()}>
              {editing ? 'Save changes' : 'Verify & Add'}
            </Button>
          </Group>
        </Group>
      </Stack>
    </Modal>
  );
}
