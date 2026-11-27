import path from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, 'src'),
    },
  },
  build: {
    target: 'es2022',
    cssCodeSplit: true,
    sourcemap: false,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('@xterm/')) return 'vendor-xterm';
          if (id.includes('@codemirror/')) return 'vendor-codemirror';
          if (id.includes('mathjs')) return 'vendor-mathjs';
          if (id.includes('@material/material-color-utilities')) return 'vendor-m3-color';
          if (id.includes('@zenfs/')) return 'vendor-zenfs';
          if (id.includes('html-to-image')) return 'vendor-screenshot';
          return undefined;
        },
      },
    },
  },
});
