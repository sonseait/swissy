import { useEffect, useMemo, useState } from 'react';
import {
  ActionIcon,
  Button,
  Group,
  Modal,
  ScrollArea,
  Select,
  SimpleGrid,
  Stack,
  Text,
  TextInput,
  Title,
  Tooltip,
} from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { HugeiconsIcon } from '@hugeicons/react';
import {
  Add01Icon,
  Calendar01Icon,
  Clock01Icon,
  CodeIcon,
  Copy01Icon,
  Delete02Icon,
  HashtagIcon,
  Search01Icon,
  Timer01Icon,
} from '@hugeicons/core-free-icons';
import { PageHeader } from '@/components/PageHeader';
import { copyText } from '@/lib/api';
import { tzAll, tzDelete, tzPut, tzSeedIfEmpty, type PinnedTimezone } from '@/lib/idb';
import { timeInZone } from '@/lib/time';

function allTimezones(): string[] {
  try {
    return Intl.supportedValuesOf('timeZone');
  } catch {
    return ['UTC', 'Asia/Ho_Chi_Minh', 'America/New_York', 'Europe/London', 'Asia/Tokyo'];
  }
}

function fmtOffset(min: number): string {
  const sign = min >= 0 ? '+' : '-';
  const a = Math.abs(min);
  return `${sign}${String(Math.floor(a / 60)).padStart(2, '0')}:${String(a % 60).padStart(2, '0')}`;
}

function fmtInTz(instant: number, tz: string): string {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: tz,
    hour12: false,
    weekday: 'short',
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).format(instant);
}

async function copyTime(value: string, label: string) {
  notifications.show(
    await copyText(value)
      ? { message: `Copied ${label}` }
      : { color: 'red', message: 'Clipboard unavailable.' },
  );
}

function BoundaryRow({ edge, period, epochMs }: { edge: 'Start' | 'End'; period: string; epochMs: number }) {
  const iso = new Date(epochMs).toISOString();
  return (
    <Group wrap="nowrap" gap={6}>
      <Text size="xs" c="var(--au-muted)" style={{ flex: '0 0 2rem' }}>{edge}</Text>
      <Text
        component="time"
        dateTime={iso}
        size="xs"
        className="mono"
        style={{ minWidth: 0, overflowX: 'auto', whiteSpace: 'nowrap' }}
      >
        {iso}
      </Text>
      <ActionIcon.Group>
        <Tooltip label="Copy JSON">
          <ActionIcon
            size={24}
            variant="default"
            aria-label={`Copy JSON for ${edge.toLowerCase()} of ${period}`}
            onClick={() => void copyTime(JSON.stringify(iso), 'JSON string')}
          >
            <HugeiconsIcon icon={CodeIcon} size={14} aria-hidden />
          </ActionIcon>
        </Tooltip>
        <Tooltip label={`Copy epoch ms (${epochMs})`}>
          <ActionIcon
            size={24}
            variant="default"
            aria-label={`Copy epoch milliseconds for ${edge.toLowerCase()} of ${period}`}
            onClick={() => void copyTime(String(epochMs), 'epoch milliseconds')}
          >
            <HugeiconsIcon icon={HashtagIcon} size={14} aria-hidden />
          </ActionIcon>
        </Tooltip>
      </ActionIcon.Group>
    </Group>
  );
}

export function TimePage() {
  const browserTz = useMemo(() => Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC', []);
  const tzList = useMemo(() => [...new Set(['UTC', browserTz, ...allTimezones()])], [browserTz]);

  const [srcTz, setSrcTz] = useState(browserTz);
  const zone = useMemo(() => timeInZone(srcTz), [srcTz]);
  const [localStr, setLocalStr] = useState(() => zone.inputValue(Date.now()));
  const [pinned, setPinned] = useState<PinnedTimezone[]>([]);
  const [addOpen, setAddOpen] = useState(false);
  const [searchTz, setSearchTz] = useState('');

  useEffect(() => {
    void tzSeedIfEmpty().then(setPinned);
  }, []);

  const instant = zone.fromInput(localStr);
  const iso = instant === null ? '' : new Date(instant).toISOString();
  const epoch = instant === null ? '' : String(Math.floor(instant / 1000));

  const filteredZones = useMemo(() => {
    const q = searchTz.trim().toLowerCase();
    return tzList.filter((z) => z.toLowerCase().includes(q)).slice(0, 80);
  }, [tzList, searchTz]);

  return (
    <Stack gap="lg">
      <PageHeader
        eyebrow="World clocks & epochs"
        title="Time & time zones"
        subtitle="Convert timestamps, copy calendar boundaries, and pin your favorite time zones."
        right={
          <Button
            leftSection={<HugeiconsIcon icon={Add01Icon} size={16} />}
            onClick={() => {
              setSearchTz('');
              setAddOpen(true);
            }}
          >
            Pin timezone
          </Button>
        }
      />

      <div className="au-card" style={{ padding: '16px 20px' }}>
        <Group gap="md" align="flex-end" wrap="wrap">
          <Select
            label="Source timezone"
            searchable
            data={tzList}
            value={srcTz}
            onChange={(v) => v && setSrcTz(v)}
            style={{ minWidth: 240 }}
          />
          <TextInput
            label="Date & time"
            type="datetime-local"
            step="1"
            min="0001-01-01T00:00"
            max="9999-12-31T23:59:59"
            className="mono"
            error={localStr && instant === null ? 'This date and time is invalid in the source timezone.' : undefined}
            value={localStr}
            onChange={(e) => setLocalStr(e.currentTarget.value)}
          />
          <Button
            variant="default"
            onClick={() => setLocalStr(zone.inputValue(Date.now()))}
          >
            Now
          </Button>
        </Group>

        {instant !== null && (
          <Group gap="xl" mt="md" pt="md" style={{ borderTop: '1px solid var(--au-border)' }}>
            <Group gap="xs">
              <Text size="xs" fw={700} tt="uppercase" c="dimmed">
                UTC ISO
              </Text>
              <Text size="sm" fw={600} className="mono">
                {iso}
              </Text>
              <ActionIcon
                size="xs"
                variant="subtle"
                aria-label="Copy ISO"
                onClick={() => void copyTime(iso, 'ISO timestamp')}
              >
                <HugeiconsIcon icon={Copy01Icon} size={13} />
              </ActionIcon>
            </Group>

            <Group gap="xs">
              <Text size="xs" fw={700} tt="uppercase" c="dimmed">
                Unix Epoch (s)
              </Text>
              <Text size="sm" fw={600} className="mono">
                {epoch}
              </Text>
              <ActionIcon
                size="xs"
                variant="subtle"
                aria-label="Copy Epoch"
                onClick={() => void copyTime(epoch, 'Unix epoch')}
              >
                <HugeiconsIcon icon={Copy01Icon} size={13} />
              </ActionIcon>
            </Group>
          </Group>
        )}
      </div>

      <Stack component="section" aria-labelledby="time-boundaries" gap="md">
        <div>
          <Title order={2} size="h3" id="time-boundaries">
            Period boundaries
          </Title>
          <Text size="sm" c="dimmed">
            Boundaries use {srcTz}. Weeks start on Monday; ends are inclusive.
          </Text>
        </div>
        {instant === null ? (
          <Text size="sm" c="dimmed">Choose a valid date and time to see its boundaries.</Text>
        ) : (
          <SimpleGrid cols={{ base: 1, sm: 2, xl: 3 }} spacing="sm">
            {zone.boundaries(instant).map(({ period, start, end }) => (
              <Stack component="article" key={period} className="au-card" p="sm" gap="xs">
                <Group gap="xs">
                  <span className="au-icon-box au-icon-box-sm">
                    <HugeiconsIcon
                      icon={period === 'minute' ? Timer01Icon : period === 'hour' ? Clock01Icon : Calendar01Icon}
                      size={16}
                      aria-hidden
                    />
                  </span>
                  <Title order={3} size="sm" tt="capitalize">{period}</Title>
                </Group>
                <Stack gap={4}>
                  <BoundaryRow edge="Start" period={period} epochMs={start} />
                  <BoundaryRow edge="End" period={period} epochMs={end} />
                </Stack>
              </Stack>
            ))}
          </SimpleGrid>
        )}
      </Stack>

      <SimpleGrid cols={{ base: 1, sm: 2, lg: 3 }} spacing="md">
        {pinned.map((t) => {
          const off = instant === null ? null : Math.round(timeInZone(t.name).offsetAt(instant) / 60_000);
          const formatted = instant === null ? '' : fmtInTz(instant, t.name);
          return (
            <div key={t.name} className="au-card" style={{ padding: '18px 20px' }}>
              <Group justify="space-between" mb="xs">
                <Group gap="xs" wrap="nowrap" style={{ minWidth: 0 }}>
                  <span className="au-icon-box au-icon-box-sm">
                    <HugeiconsIcon icon={Clock01Icon} size={15} />
                  </span>
                  <Text size="sm" fw={700} truncate>
                    {t.name}
                  </Text>
                </Group>
                <Tooltip label="Unpin">
                  <ActionIcon
                    size="sm"
                    variant="subtle"
                    color="red"
                    aria-label={`Remove ${t.name}`}
                    onClick={async () => {
                      await tzDelete(t.name);
                      setPinned(await tzAll());
                    }}
                  >
                    <HugeiconsIcon icon={Delete02Icon} size={14} />
                  </ActionIcon>
                </Tooltip>
              </Group>

              {off !== null && (
                <>
                  <Text fz={17} fw={700} className="mono" mt="xs">
                    {formatted}
                  </Text>
                  <Group justify="space-between" mt="xs">
                    <span className="au-status-pill brand">UTC {fmtOffset(off)}</span>
                    <ActionIcon
                      size="sm"
                      variant="subtle"
                      aria-label="Copy formatted time"
                      onClick={() => void copyTime(formatted, t.name)}
                    >
                      <HugeiconsIcon icon={Copy01Icon} size={14} />
                    </ActionIcon>
                  </Group>
                </>
              )}
            </div>
          );
        })}
      </SimpleGrid>

      <Modal opened={addOpen} onClose={() => setAddOpen(false)} title="Pin timezone">
        <Stack gap="sm">
          <TextInput
            placeholder="Search timezone (e.g. Asia/Tokyo, Europe/Berlin)…"
            leftSection={<HugeiconsIcon icon={Search01Icon} size={15} />}
            value={searchTz}
            onChange={(e) => setSearchTz(e.currentTarget.value)}
            autoFocus
          />
          <ScrollArea.Autosize mah={320}>
            <Stack gap={2}>
              {filteredZones.map((z) => (
                <button
                  key={z}
                  type="button"
                  className="au-nav-item"
                  onClick={async () => {
                    const existing = await tzAll();
                    await tzPut(z, existing.length);
                    setPinned(await tzAll());
                    setAddOpen(false);
                  }}
                >
                  <span className="mono" style={{ fontSize: 13 }}>
                    {z}
                  </span>
                </button>
              ))}
            </Stack>
          </ScrollArea.Autosize>
        </Stack>
      </Modal>
    </Stack>
  );
}
