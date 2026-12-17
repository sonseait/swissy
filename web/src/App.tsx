import { useEffect, useState } from 'react';
import { AuroraShell } from '@/components/AuroraShell';
import { CloudflarePage } from '@/pages/CloudflarePage';
import { ImagePage } from '@/pages/ImagePage';
import { LoginsPage } from '@/pages/LoginsPage';
import { MailsPage } from '@/pages/MailsPage';
import { MarkdownPage } from '@/pages/MarkdownPage';
import { OverviewPage } from '@/pages/OverviewPage';
import { PastesPage } from '@/pages/PastesPage';
import { QRPage } from '@/pages/QRPage';
import { TextPage } from '@/pages/TextPage';
import { TimePage } from '@/pages/TimePage';
import { TOTPsPage } from '@/pages/TOTPsPage';
import { WebhooksPage } from '@/pages/WebhooksPage';
import { parseHashRoute } from '@/routes';

export function App() {
  const [loc, setLoc] = useState(() => parseHashRoute());

  useEffect(() => {
    if (!window.location.hash) {
      window.location.hash = '#/overview';
    }
    const onHashChange = () => setLoc(parseHashRoute());
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const { route, rest } = loc;

  return (
    <AuroraShell route={route}>
      {route === 'overview' && <OverviewPage />}
      {route === 'cloudflare' && <CloudflarePage />}
      {route === 'totps' && <TOTPsPage />}
      {route === 'logins' && <LoginsPage />}
      {route === 'mails' && <MailsPage idOrAddr={rest.join('/')} />}
      {route === 'text' && <TextPage toolId={rest[0] || 'case'} />}
      {route === 'time' && <TimePage />}
      {route === 'image' && <ImagePage />}
      {route === 'md' && <MarkdownPage />}
      {route === 'qr' && <QRPage />}
      {route === 'pastes' && <PastesPage publicId={rest[0] || ''} />}
      {route === 'webhooks' && <WebhooksPage publicId={rest[0] || ''} />}
    </AuroraShell>
  );
}
