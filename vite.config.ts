import path from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

function localHyperbeamMiddlewarePlugin(): Plugin {
  const attach = (middlewares: {
    use: (path: string, handler: (req: IncomingMessage, res: ServerResponse, next: () => void) => void) => void;
  }) => {
    middlewares.use('/api/hyperbeam', (req, res, next) => {
      if (req.method !== 'POST' && req.method !== 'DELETE') {
        next();
        return;
      }
      const apiKey = process.env.HYPERBEAM_API_KEY?.trim();
      if (!apiKey) {
        res.statusCode = 200;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store');
        res.end(
          JSON.stringify({
            available: false,
            reason: 'hyperbeam_unconfigured',
            message: 'Set HYPERBEAM_API_KEY locally or in Cloudflare Pages to stream cloud tabs.',
          }),
        );
        return;
      }

      const chunks: Buffer[] = [];
      req.on('data', (c: Buffer) => chunks.push(c));
      req.on('end', async () => {
        try {
          const raw = Buffer.concat(chunks).toString('utf8');
          const parsed = raw ? (JSON.parse(raw) as { action?: string; start_url?: string; session_id?: string }) : {};
          if (req.method === 'DELETE' || parsed.action === 'close') {
            const sid = parsed.session_id;
            if (sid) {
              await fetch(`https://engine.hyperbeam.com/v0/vm/${encodeURIComponent(sid)}`, {
                method: 'DELETE',
                headers: { Authorization: `Bearer ${apiKey}` },
              }).catch(() => {});
            }
            res.statusCode = 200;
            res.setHeader('Content-Type', 'application/json; charset=utf-8');
            res.end(JSON.stringify({ ok: true }));
            return;
          }

          const upstream = await fetch('https://engine.hyperbeam.com/v0/vm', {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${apiKey}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              start_url: parsed.start_url || 'https://himanshugunwant.com',
              kiosk: true,
              dark: true,
              ublock: true,
              timeout: { offline: 20, inactive: 120, absolute: 300 },
            }),
          });
          if (!upstream.ok) {
            res.statusCode = 200;
            res.setHeader('Content-Type', 'application/json; charset=utf-8');
            res.end(JSON.stringify({ available: false, reason: 'upstream_error' }));
            return;
          }
          const json = (await upstream.json()) as { session_id?: string; embed_url?: string };
          res.statusCode = 200;
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.end(
            JSON.stringify({
              available: true,
              session_id: json.session_id,
              embed_url: json.embed_url,
              expires_in_sec: 300,
            }),
          );
        } catch {
          res.statusCode = 200;
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.end(JSON.stringify({ available: false, reason: 'network_error' }));
        }
      });
    });
  };

  return {
    name: 'local-hyperbeam-api',
    configureServer(server) {
      attach(server.middlewares);
    },
    configurePreviewServer(server) {
      attach(server.middlewares);
    },
  };
}

export default defineConfig({
  plugins: [react(), localHyperbeamMiddlewarePlugin()],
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
          if (id.includes('@hyperbeam/') || id.includes('cbor-x')) return 'vendor-hyperbeam';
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
