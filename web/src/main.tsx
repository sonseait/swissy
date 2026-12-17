import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { MantineProvider } from '@mantine/core';
import { Notifications } from '@mantine/notifications';
import '@mantine/core/styles.css';
import '@mantine/notifications/styles.css';
import 'highlight.js/styles/github-dark.css';
import '@/styles/aurora.css';
import { auroraTheme } from '@/theme';
import { App } from '@/App';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <MantineProvider theme={auroraTheme} defaultColorScheme="dark">
      <Notifications position="bottom-right" autoClose={2400} />
      <App />
    </MantineProvider>
  </StrictMode>,
);
