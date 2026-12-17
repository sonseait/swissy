import { useEffect, useMemo, useState } from 'react';
import { Button, Checkbox, Group, SimpleGrid, Stack, Text, Textarea } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { HugeiconsIcon } from '@hugeicons/react';
import { Cancel01Icon, FileEditIcon, PrinterIcon } from '@hugeicons/core-free-icons';
import DOMPurify from 'dompurify';
import hljs from 'highlight.js';
import { marked } from 'marked';
import { PageHeader } from '@/components/PageHeader';

const MD_STORAGE = 'swissy.md.draft';

const SAMPLE_MD = `# Aurora Markdown Studio

Write **bold**, *italic*, and \`inline code\` with live GitHub-flavored preview.

## Code block

\`\`\`go
package main

import "fmt"

func main() {
    fmt.Println("Hello from Swissy Aurora")
}
\`\`\`

## Table

| Feature | Status |
| --- | --- |
| Multi-account Cloudflare DNS | Active |
| Viper .env config | Active |

> Clean typography, instant print to PDF, and local draft persistence.
`;

marked.use({
  gfm: true,
  breaks: false,
  renderer: {
    code({ text, lang }) {
      let highlighted = text;
      try {
        highlighted =
          lang && hljs.getLanguage(lang)
            ? hljs.highlight(text, { language: lang }).value
            : hljs.highlightAuto(text).value;
      } catch {
        // fallback to plain
      }
      return `<pre><code class="hljs language-${lang || ''}">${highlighted}</code></pre>`;
    },
  },
});

export function MarkdownPage() {
  const [md, setMd] = useState(() => localStorage.getItem(MD_STORAGE) || '');
  const [wrapCode, setWrapCode] = useState(
    () => localStorage.getItem(`${MD_STORAGE}.wrap`) !== '0',
  );

  useEffect(() => {
    localStorage.setItem(MD_STORAGE, md);
  }, [md]);

  useEffect(() => {
    localStorage.setItem(`${MD_STORAGE}.wrap`, wrapCode ? '1' : '0');
  }, [wrapCode]);

  const html = useMemo(() => {
    const raw = marked.parse(md) as string;
    return DOMPurify.sanitize(raw);
  }, [md]);

  const handlePrint = () => {
    const win = window.open('', '_blank');
    if (!win) {
      notifications.show({ color: 'orange', message: 'Popup blocked by browser' });
      return;
    }
    win.document.write(`<!doctype html><html><head><meta charset="utf-8" /><title>Markdown Print</title>
<style>
  body { font-family: Inter, -apple-system, sans-serif; color: #1a1412; max-width: 780px; margin: 32px auto; padding: 0 20px; line-height: 1.65; font-size: 14px; }
  pre { background: #18120f; color: #f6eee8; padding: 12px 14px; border-radius: 8px; overflow-x: auto; ${wrapCode ? 'white-space: pre-wrap; word-break: break-word;' : ''} }
  code { font-family: "JetBrains Mono", monospace; font-size: 12.5px; }
  table { border-collapse: collapse; width: 100%; margin: 1em 0; }
  th, td { border: 1px solid #ddd; padding: 7px 10px; }
  blockquote { border-left: 3px solid #a84c2e; padding-left: 12px; color: #555; margin-left: 0; }
</style></head><body>${html}<script>window.onload = () => setTimeout(() => window.print(), 200);</script></body></html>`);
    win.document.close();
  };

  return (
    <Stack gap="md">
      <PageHeader
        eyebrow="Document editor"
        title="Markdown"
        subtitle="Edit GitHub-flavored Markdown with sanitized live preview, local draft saving, and print/PDF export."
        right={
          <Group gap="xs">
            <Checkbox
              size="xs"
              label="Wrap code"
              checked={wrapCode}
              onChange={(e) => setWrapCode(e.currentTarget.checked)}
            />
            <Button
              size="xs"
              variant="default"
              leftSection={<HugeiconsIcon icon={FileEditIcon} size={14} />}
              onClick={() => setMd(SAMPLE_MD)}
            >
              Load sample
            </Button>
            <Button
              size="xs"
              variant="default"
              leftSection={<HugeiconsIcon icon={Cancel01Icon} size={14} />}
              onClick={() => setMd('')}
            >
              Clear
            </Button>
            <Button
              size="xs"
              leftSection={<HugeiconsIcon icon={PrinterIcon} size={14} />}
              onClick={handlePrint}
            >
              Print / PDF
            </Button>
          </Group>
        }
      />

      <SimpleGrid cols={{ base: 1, lg: 2 }} spacing="md">
        <div className="au-card" style={{ padding: 16 }}>
          <Text size="xs" fw={700} tt="uppercase" c="dimmed" mb={8}>
            Markdown source
          </Text>
          <Textarea
            placeholder="# Start writing…"
            value={md}
            onChange={(e) => setMd(e.currentTarget.value)}
            minRows={20}
            autosize
            maxRows={32}
            styles={{
              input: {
                fontFamily: '"JetBrains Mono", monospace',
                fontSize: 13,
                lineHeight: 1.65,
              },
            }}
          />
        </div>

        <div className="au-card" style={{ padding: '20px 24px', minHeight: 460, overflow: 'auto' }}>
          <Text size="xs" fw={700} tt="uppercase" c="dimmed" mb={10}>
            Live preview
          </Text>
          <div
            className={`au-md-preview ${wrapCode ? 'wrap-code' : ''}`}
            dangerouslySetInnerHTML={{ __html: html }}
          />
        </div>
      </SimpleGrid>
    </Stack>
  );
}
