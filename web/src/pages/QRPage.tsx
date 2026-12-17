import { useEffect, useState } from 'react';
import { Badge, Box, Button, Group, Stack, Text, Textarea } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { HugeiconsIcon } from '@hugeicons/react';
import { Download01Icon, QrCodeIcon } from '@hugeicons/core-free-icons';
import { PageHeader } from '@/components/PageHeader';

const QR_STORAGE = 'swissy.qr.last';

const TEMPLATES: [string, string][] = [
  ['URL', 'https://example.com'],
  ['Wi-Fi', 'WIFI:T:WPA;S:NETWORK;P:password;;'],
  ['Email', 'mailto:someone@example.com?subject=Hi'],
  ['Phone', 'tel:+1234567890'],
  ['SMS', 'sms:+1234567890:Hello'],
  ['Location', 'geo:37.7749,-122.4194'],
  ['vCard', 'BEGIN:VCARD\nVERSION:3.0\nN:Doe;John\nTEL:+1234567890\nEMAIL:john@example.com\nEND:VCARD'],
];

const SIZES = [200, 320, 512, 800];

export function QRPage() {
  const [text, setText] = useState(() => localStorage.getItem(QR_STORAGE) || '');
  const [debounced, setDebounced] = useState(text);
  const [size, setSize] = useState(320);

  useEffect(() => {
    const id = window.setTimeout(() => {
      setDebounced(text);
      if (text.trim()) localStorage.setItem(QR_STORAGE, text);
    }, 220);
    return () => clearTimeout(id);
  }, [text]);

  const qrUrl = debounced.trim()
    ? `/api/qr?size=${size}&text=${encodeURIComponent(debounced)}`
    : '';

  const handleDownload = async () => {
    if (!qrUrl) {
      notifications.show({ color: 'orange', message: 'Enter content first' });
      return;
    }
    const res = await fetch(qrUrl);
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `qr-${size}.png`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    notifications.show({ message: `Downloaded qr-${size}.png` });
  };

  return (
    <Stack gap="lg">
      <PageHeader
        eyebrow="Encoder"
        title="QR codes"
        subtitle="Generate crisp PNG QR codes for URLs, Wi-Fi credentials, vCards, and plain text."
        right={
          <Button
            disabled={!qrUrl}
            leftSection={<HugeiconsIcon icon={Download01Icon} size={15} />}
            onClick={() => void handleDownload()}
          >
            Download PNG
          </Button>
        }
      />

      <Box
        style={{
          display: 'grid',
          gridTemplateColumns: 'minmax(0, 1fr) 360px',
          gap: 18,
          alignItems: 'start',
        }}
      >
        <div className="au-card" style={{ padding: 20 }}>
          <Stack gap="md">
            <div>
              <Text size="xs" fw={700} tt="uppercase" c="dimmed" mb={8}>
                Quick templates
              </Text>
              <Group gap={6}>
                {TEMPLATES.map(([label, val]) => (
                  <Badge
                    key={label}
                    variant="light"
                    color="aurora"
                    style={{ cursor: 'pointer', textTransform: 'none' }}
                    onClick={() => setText(val)}
                  >
                    {label}
                  </Badge>
                ))}
              </Group>
            </div>

            <Textarea
              label="Content"
              placeholder="Paste a URL, Wi-Fi string, vCard, or text…"
              minRows={8}
              autosize
              value={text}
              onChange={(e) => setText(e.currentTarget.value)}
              styles={{
                input: {
                  fontFamily: '"JetBrains Mono", monospace',
                  fontSize: 13,
                },
              }}
            />

            <div>
              <Text size="xs" fw={700} tt="uppercase" c="dimmed" mb={8}>
                Output size
              </Text>
              <Group gap={8}>
                {SIZES.map((s) => (
                  <Badge
                    key={s}
                    size="lg"
                    variant={size === s ? 'filled' : 'light'}
                    color={size === s ? 'aurora' : 'gray'}
                    style={{ cursor: 'pointer' }}
                    onClick={() => setSize(s)}
                  >
                    {s}px
                  </Badge>
                ))}
              </Group>
            </div>
          </Stack>
        </div>

        <div
          className="au-card"
          style={{
            padding: 24,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: 14,
          }}
        >
          {qrUrl ? (
            <>
              <img
                src={qrUrl}
                alt="Generated QR code"
                style={{
                  background: '#fff',
                  padding: 14,
                  borderRadius: 14,
                  maxWidth: '100%',
                  display: 'block',
                }}
              />
              <Text size="xs" c="dimmed" className="mono">
                {debounced.length} chars · {size}×{size} PNG
              </Text>
            </>
          ) : (
            <Stack align="center" py="xl" gap="xs">
              <span className="au-icon-box">
                <HugeiconsIcon icon={QrCodeIcon} size={20} />
              </span>
              <Text size="sm" c="dimmed">
                Enter content to preview QR code
              </Text>
            </Stack>
          )}
        </div>
      </Box>
    </Stack>
  );
}
