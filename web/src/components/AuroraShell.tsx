import { useEffect, useState, type ReactNode } from 'react';
import {
  Drawer,
  Modal,
  ScrollArea,
  Stack,
  Text,
  TextInput,
  Tooltip,
  useComputedColorScheme,
  useMantineColorScheme,
} from '@mantine/core';
import { HugeiconsIcon } from '@hugeicons/react';
import {
  ArrowRight01Icon,
  ComputerIcon,
  Menu01Icon,
  Moon02Icon,
  Search01Icon,
  Shield01Icon,
  Sun01Icon,
} from '@hugeicons/core-free-icons';
import { NAV_GROUPS, NAV_ITEMS, navigateTo, type RouteKey } from '@/routes';
import { TEXT_TOOLS } from '@/lib/textTools';

interface AuroraShellProps {
  route: RouteKey;
  children: ReactNode;
}

export function AuroraShell({ route, children }: AuroraShellProps) {
  const { setColorScheme } = useMantineColorScheme();
  const computedScheme = useComputedColorScheme('dark', { getInitialValueInEffect: true });
  const [mobileOpen, setMobileOpen] = useState(false);
  const [cmdOpen, setCmdOpen] = useState(false);
  const [cmdQuery, setCmdQuery] = useState('');

  const activeNav = NAV_ITEMS.find((n) => n.key === route) || NAV_ITEMS[0];

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCmdQuery('');
        setCmdOpen((o) => !o);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const toggleScheme = () => {
    setColorScheme(computedScheme === 'dark' ? 'light' : 'dark');
  };

  const handleNav = (key: RouteKey) => {
    navigateTo(key);
    setMobileOpen(false);
  };

  const renderSidebarBody = () => (
    <>
      <div
        className="au-brand"
        role="button"
        tabIndex={0}
        onClick={() => handleNav('overview')}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') handleNav('overview');
        }}
      >
        <div className="au-brand-badge">
          <HugeiconsIcon icon={ComputerIcon} size={20} strokeWidth={1.8} />
        </div>
        <div>
          <div className="au-brand-title">SWISSY</div>
          <div className="au-brand-sub">Aurora toolbox</div>
        </div>
      </div>

      <div className="au-nav-scroll">
        {NAV_GROUPS.map((group) => (
          <div key={group}>
            <div className="au-nav-group-label">{group}</div>
            <div className="au-nav-list">
              {NAV_ITEMS.filter((item) => item.section === group).map((item) => (
                <button
                  key={item.key}
                  type="button"
                  className={`au-nav-item ${item.key === route ? 'active' : ''}`}
                  onClick={() => handleNav(item.key)}
                >
                  <span className="au-nav-ico">
                    <HugeiconsIcon icon={item.icon} size={17} strokeWidth={1.7} />
                  </span>
                  <span>{item.label}</span>
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>

      <div className="au-sidebar-footer">
        <div className="au-manifesto">
          <span style={{ color: 'var(--au-eyebrow)', marginTop: 2, flexShrink: 0 }}>
            <HugeiconsIcon icon={Shield01Icon} size={16} strokeWidth={1.8} />
          </span>
          <div>
            <div className="au-manifesto-title">Your workspace. Your control.</div>
            <div className="au-manifesto-sub">Local utilities, SQLite persistence.</div>
          </div>
        </div>
        <div className="au-status-foot">
          <span className="au-live-dot" />
          <span>Local workspace</span>
        </div>
      </div>
    </>
  );

  const q = cmdQuery.trim().toLowerCase();
  const matchedRoutes = NAV_ITEMS.filter(
    (n) =>
      !q ||
      n.label.toLowerCase().includes(q) ||
      n.description.toLowerCase().includes(q) ||
      n.key.includes(q),
  );
  const matchedTextTools = q
    ? TEXT_TOOLS.filter((t) => t.name.toLowerCase().includes(q) || t.id.includes(q)).slice(0, 8)
    : [];

  return (
    <div className="au-shell">
      <aside className="au-sidebar" aria-label="Workspace navigation">
        {renderSidebarBody()}
      </aside>

      <Drawer
        opened={mobileOpen}
        onClose={() => setMobileOpen(false)}
        size={270}
        padding="md"
        withCloseButton={false}
        styles={{
          content: { backgroundColor: 'var(--au-surface)', color: 'var(--au-text)' },
          body: { display: 'flex', flexDirection: 'column', height: '100%' },
        }}
      >
        {renderSidebarBody()}
      </Drawer>

      <div className="au-main-col">
        <header className="au-topbar">
          <div className="au-crumb">
            <button
              type="button"
              className="au-circle-btn au-mobile-menu-btn"
              aria-label="Open navigation"
              onClick={() => setMobileOpen(true)}
            >
              <HugeiconsIcon icon={Menu01Icon} size={17} />
            </button>
            <span>Workspace</span>
            <HugeiconsIcon icon={ArrowRight01Icon} size={13} />
            <strong>{activeNav.label}</strong>
          </div>

          <div className="au-topbar-right">
            <button
              type="button"
              className="au-cmd-btn"
              onClick={() => {
                setCmdQuery('');
                setCmdOpen(true);
              }}
            >
              <HugeiconsIcon icon={Search01Icon} size={14} />
              <span>Jump to…</span>
              <span className="au-cmd-kbd">⌘K</span>
            </button>

            <span className="au-pill-badge">
              <HugeiconsIcon icon={Shield01Icon} size={13} />
              <span>Control Plane</span>
            </span>

            <Tooltip
              label={computedScheme === 'dark' ? 'Switch to Light Aurora' : 'Switch to Dark Aurora'}
            >
              <button
                type="button"
                className="au-circle-btn"
                aria-label="Toggle color scheme"
                onClick={toggleScheme}
              >
                <HugeiconsIcon
                  icon={computedScheme === 'dark' ? Sun01Icon : Moon02Icon}
                  size={16}
                />
              </button>
            </Tooltip>

            <Tooltip label="Workspace overview">
              <button
                type="button"
                className="au-avatar-btn"
                aria-label="Go to Overview"
                onClick={() => handleNav('overview')}
              >
                SW
              </button>
            </Tooltip>
          </div>
        </header>

        <main className="au-content">{children}</main>

        <footer className="au-footer">
          <span>Swissy Toolbox</span>
          <span>Private by design.</span>
        </footer>
      </div>

      <Modal
        opened={cmdOpen}
        onClose={() => setCmdOpen(false)}
        title="Jump to tool"
        size="md"
        padding="md"
      >
        <Stack gap="sm">
          <TextInput
            placeholder="Type a module or text tool (e.g. cloudflare, totp, json, yaml)…"
            value={cmdQuery}
            onChange={(e) => setCmdQuery(e.currentTarget.value)}
            leftSection={<HugeiconsIcon icon={Search01Icon} size={16} />}
            autoFocus
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                if (matchedRoutes.length) {
                  navigateTo(matchedRoutes[0].key);
                  setCmdOpen(false);
                } else if (matchedTextTools.length) {
                  navigateTo('text', matchedTextTools[0].id);
                  setCmdOpen(false);
                }
              }
            }}
          />
          <ScrollArea.Autosize mah={360}>
            <Stack gap={4}>
              {matchedRoutes.map((item) => (
                <button
                  key={item.key}
                  type="button"
                  className="au-nav-item"
                  onClick={() => {
                    navigateTo(item.key);
                    setCmdOpen(false);
                  }}
                >
                  <span className="au-icon-box au-icon-box-sm">
                    <HugeiconsIcon icon={item.icon} size={15} />
                  </span>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <Text size="sm" fw={600}>
                      {item.label}
                    </Text>
                    <Text size="xs" c="dimmed" truncate>
                      {item.description}
                    </Text>
                  </div>
                </button>
              ))}
              {matchedTextTools.length > 0 && (
                <>
                  <div className="au-nav-group-label" style={{ marginTop: 8 }}>
                    TEXT UTILITIES
                  </div>
                  {matchedTextTools.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      className="au-nav-item"
                      onClick={() => {
                        navigateTo('text', t.id);
                        setCmdOpen(false);
                      }}
                    >
                      <Text size="sm" fw={500}>
                        {t.name}
                      </Text>
                      <Text size="xs" c="dimmed" ml="auto">
                        {t.group}
                      </Text>
                    </button>
                  ))}
                </>
              )}
              {matchedRoutes.length === 0 && matchedTextTools.length === 0 && (
                <Text size="sm" c="dimmed" p="sm">
                  No matching tools.
                </Text>
              )}
            </Stack>
          </ScrollArea.Autosize>
        </Stack>
      </Modal>
    </div>
  );
}
