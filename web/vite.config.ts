import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import fs from 'node:fs';
import path from 'node:path';

const distDir = path.resolve(__dirname, '../internal/web/dist');

export default defineConfig({
  plugins: [
    react(),
    {
      name: 'preserve-dist-gitkeep',
      closeBundle() {
        fs.mkdirSync(distDir, { recursive: true });
        fs.writeFileSync(path.join(distDir, '.gitkeep'), '');
      },
    },
  ],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, 'src'),
    },
  },
  build: {
    outDir: distDir,
    emptyOutDir: true,
    sourcemap: false,
    rollupOptions: {
      output: {
        manualChunks: {
          mantine: ['@mantine/core', '@mantine/hooks', '@mantine/notifications'],
          highlight: ['highlight.js'],
          sql: ['sql-formatter'],
        },
      },
    },
  },
  server: {
    port: 5173,
    proxy: {
      '/api': 'http://127.0.0.1:8080',
      '/hook': 'http://127.0.0.1:8080',
      '/p': 'http://127.0.0.1:8080',
    },
  },
});
