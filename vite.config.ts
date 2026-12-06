import { defineConfig, loadEnv } from 'vite';
import type { Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath, URL } from 'node:url';

/**
 * Dev-only stand-in for the /api/roboflow serverless function so
 * `npm run dev` works without the Vercel runtime. The Roboflow key is read
 * from your local .env as ROBOFLOW_API_KEY (no VITE_ prefix) on the Node side
 * only — it is never sent to, or bundled for, the browser.
 */
function devRoboflowProxy(serverEnv: Record<string, string>): Plugin {
  return {
    name: 'civiceye-dev-roboflow-proxy',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/api/roboflow', (req, res) => {
        if (req.method !== 'POST') {
          res.statusCode = 405;
          res.end(JSON.stringify({ error: 'Use POST.' }));
          return;
        }
        const apiKey = serverEnv.ROBOFLOW_API_KEY || '';
        const workspace = serverEnv.ROBOFLOW_WORKSPACE || 'aswathram-kumar';
        const workflowId =
          serverEnv.ROBOFLOW_WORKFLOW_ID || 'civiceye-pothole-reporting-starter-1786336062967';
        const chunks: Buffer[] = [];
        req.on('data', (c: Buffer) => chunks.push(c));
        req.on('end', async () => {
          res.setHeader('Content-Type', 'application/json');
          if (!apiKey) {
            res.statusCode = 503;
            res.end(JSON.stringify({ error: 'Set ROBOFLOW_API_KEY in .env (server-only).', fallback: true }));
            return;
          }
          try {
            const body = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}') as { image?: string };
            const rf = await fetch(
              `https://serverless.roboflow.com/${encodeURIComponent(workspace)}/workflows/${encodeURIComponent(workflowId)}`,
              {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ api_key: apiKey, inputs: { image: { type: 'base64', value: body.image } } }),
              },
            );
            res.statusCode = rf.status;
            res.end(await rf.text());
          } catch {
            res.statusCode = 502;
            res.end(JSON.stringify({ error: 'Roboflow dev proxy failed.', fallback: true }));
          }
        });
      });
    },
  };
}

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => ({
  // Third arg '' loads ALL vars for Node-side use only. Only VITE_* vars are
  // ever exposed to client code.
  plugins: [react(), devRoboflowProxy(loadEnv(mode, process.cwd(), ''))],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  server: {
    port: 5173,
    host: true,
    open: false,
    // Allow sandboxed preview hosts (e.g. *.e2b.app) during development.
    allowedHosts: ['.e2b.app', 'localhost', '127.0.0.1'],
  },
  preview: {
    port: 4173,
  },
  build: {
    outDir: 'dist',
    sourcemap: false,
    chunkSizeWarningLimit: 1200,
    rollupOptions: {
      output: {
        // Keep the heavy map / animation vendors in separate chunks for faster first paint.
        // Vite 8's Rolldown types accept the function form consistently across
        // both the local build and CI.
        manualChunks(id) {
          if (id.includes('node_modules/react') || id.includes('node_modules/react-dom') || id.includes('node_modules/react-router')) return 'vendor-react';
          if (id.includes('node_modules/framer-motion')) return 'vendor-motion';
          if (id.includes('node_modules/@googlemaps')) return 'vendor-maps';
          return undefined;
        },
      },
    },
  },
}));
