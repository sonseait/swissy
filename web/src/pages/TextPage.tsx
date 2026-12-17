import { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Checkbox,
  Group,
  Select,
  SimpleGrid,
  Stack,
  Text,
  Textarea,
  TextInput,
} from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { HugeiconsIcon } from '@hugeicons/react';
import {
  ArrowDataTransferHorizontalIcon,
  Cancel01Icon,
  Copy01Icon,
} from '@hugeicons/core-free-icons';
import { PageHeader } from '@/components/PageHeader';
import { copyText } from '@/lib/api';
import { TEXT_TOOLS, type TextTool } from '@/lib/textTools';
import { navigateTo } from '@/routes';

interface TextPageProps {
  toolId: string;
}

function defaultOpts(tool: TextTool): Record<string, string | boolean> {
  const out: Record<string, string | boolean> = {};
  for (const o of tool.options || []) out[o.key] = o.default;
  return out;
}

export function TextPage({ toolId }: TextPageProps) {
  const tool = useMemo(
    () => TEXT_TOOLS.find((t) => t.id === toolId) || TEXT_TOOLS[0],
    [toolId],
  );
  const [opts, setOpts] = useState<Record<string, string | boolean>>(() => defaultOpts(tool));
  const [input, setInput] = useState('');
  const [output, setOutput] = useState('');
  const [err, setErr] = useState('');

  useEffect(() => {
    setOpts(defaultOpts(tool));
    setErr('');
  }, [tool]);

  const execute = async (curInput: string, curOpts: Record<string, string | boolean>) => {
    setErr('');
    try {
      const res = await tool.run(curInput, curOpts);
      setOutput(res ?? '');
    } catch (e) {
      setErr((e as Error).message || String(e));
    }
  };

  useEffect(() => {
    if (tool.sync === false) return;
    const t = window.setTimeout(() => void execute(input, opts), 140);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [input, opts, tool]);

  const groups = useMemo(() => {
    const map: Record<string, TextTool[]> = {};
    for (const t of TEXT_TOOLS) (map[t.group] ||= []).push(t);
    return Object.entries(map);
  }, []);

  return (
    <Stack gap="md">
      <PageHeader
        eyebrow={`Text utility · ${tool.group}`}
        title={tool.name}
        subtitle="Client-side formatting, encoding, line transforms, and schema conversions."
        right={
          <Group gap="xs">
            {tool.sync === false && (
              <Button size="xs" onClick={() => void execute(input, opts)}>
                Run
              </Button>
            )}
            <Button
              size="xs"
              variant="default"
              leftSection={<HugeiconsIcon icon={ArrowDataTransferHorizontalIcon} size={14} />}
              onClick={() => {
                setInput(output);
                void execute(output, opts);
              }}
            >
              Swap
            </Button>
            <Button
              size="xs"
              variant="default"
              leftSection={<HugeiconsIcon icon={Copy01Icon} size={14} />}
              onClick={async () => {
                const ok = await copyText(output);
                notifications.show({ message: ok ? 'Copied output' : 'Copy failed' });
              }}
            >
              Copy output
            </Button>
            <Button
              size="xs"
              variant="subtle"
              color="gray"
              leftSection={<HugeiconsIcon icon={Cancel01Icon} size={14} />}
              onClick={() => {
                setInput('');
                setOutput('');
                setErr('');
              }}
            >
              Clear
            </Button>
          </Group>
        }
      />

      <Box
        style={{
          display: 'grid',
          gridTemplateColumns: 'minmax(200px, 230px) minmax(0, 1fr)',
          gap: 16,
          alignItems: 'start',
        }}
      >
        <div
          className="au-card"
          style={{ padding: 12, maxHeight: 'calc(100vh - 220px)', overflowY: 'auto' }}
        >
          <Stack gap="md">
            {groups.map(([groupName, items]) => (
              <div key={groupName}>
                <div className="au-nav-group-label">{groupName}</div>
                <div className="au-nav-list">
                  {items.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      className={`au-nav-item ${item.id === tool.id ? 'active' : ''}`}
                      style={{ padding: '7px 10px', fontSize: 13 }}
                      onClick={() => navigateTo('text', item.id)}
                    >
                      {item.name}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </Stack>
        </div>

        <Stack gap="md">
          {tool.options && tool.options.length > 0 && (
            <div className="au-card" style={{ padding: '14px 16px' }}>
              <Group gap="md" align="flex-end" wrap="wrap">
                {tool.options.map((o) => {
                  if (o.type === 'select') {
                    return (
                      <Select
                        key={o.key}
                        size="xs"
                        label={o.label}
                        data={o.values.map(([value, label]) => ({ value, label }))}
                        value={String(opts[o.key] ?? o.default)}
                        onChange={(v) => setOpts((p) => ({ ...p, [o.key]: v || o.default }))}
                        style={{ minWidth: 160 }}
                      />
                    );
                  }
                  if (o.type === 'check') {
                    return (
                      <Checkbox
                        key={o.key}
                        size="xs"
                        label={o.label}
                        checked={Boolean(opts[o.key])}
                        onChange={(e) => {
                          const checked = e.currentTarget.checked;
                          setOpts((p) => ({ ...p, [o.key]: checked }));
                        }}
                        pb={6}
                      />
                    );
                  }
                  return (
                    <TextInput
                      key={o.key}
                      size="xs"
                      label={o.label}
                      value={String(opts[o.key] ?? '')}
                      onChange={(e) => {
                        const val = e.currentTarget.value;
                        setOpts((p) => ({ ...p, [o.key]: val }));
                      }}
                      style={{ minWidth: 160 }}
                    />
                  );
                })}
              </Group>
            </div>
          )}

          {err && (
            <Alert variant="light" color="red">
              {err}
            </Alert>
          )}

          <SimpleGrid cols={{ base: 1, lg: 2 }} spacing="md">
            <div className="au-card" style={{ padding: 14 }}>
              <Text size="xs" fw={700} tt="uppercase" c="dimmed" mb={8}>
                Input
              </Text>
              <Textarea
                placeholder="Paste input text…"
                value={input}
                onChange={(e) => setInput(e.currentTarget.value)}
                minRows={16}
                autosize
                maxRows={24}
                styles={{
                  input: {
                    fontFamily: '"JetBrains Mono", monospace',
                    fontSize: 13,
                    lineHeight: 1.6,
                  },
                }}
              />
            </div>

            <div className="au-card" style={{ padding: 14 }}>
              <Text size="xs" fw={700} tt="uppercase" c="dimmed" mb={8}>
                Output
              </Text>
              <Textarea
                readOnly
                placeholder="Output…"
                value={output}
                minRows={16}
                autosize
                maxRows={24}
                styles={{
                  input: {
                    fontFamily: '"JetBrains Mono", monospace',
                    fontSize: 13,
                    lineHeight: 1.6,
                  },
                }}
              />
            </div>
          </SimpleGrid>
        </Stack>
      </Box>
    </Stack>
  );
}
