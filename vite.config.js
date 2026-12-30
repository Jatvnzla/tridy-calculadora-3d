import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { extractModelFromUrl } from './src/js/extractCore.js';
import { fetchExchangeRates } from './src/js/ratesCore.js';

function localExtractMiddleware() {
  const attach = (middlewares) => {
    middlewares.use('/api/rates', async (_req, res) => {
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      try {
        const result = await fetchExchangeRates();
        res.statusCode = result.ok ? 200 : 502;
        res.end(JSON.stringify(result));
      } catch (err) {
        res.statusCode = 502;
        res.end(JSON.stringify({ ok: false, message: err?.message || 'Error consultando las tasas.' }));
      }
    });

    middlewares.use('/api/extract', async (req, res) => {
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      try {
        const reqUrl = new URL(req.url, 'http://localhost');
        let targetUrl = reqUrl.searchParams.get('url');

        if (req.method === 'POST' && !targetUrl) {
          const chunks = [];
          for await (const chunk of req) chunks.push(chunk);
          const body = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
          targetUrl = body?.url;
        }

        const result = await extractModelFromUrl(targetUrl);
        res.statusCode = result.ok ? 200 : result.blocked ? 422 : 400;
        res.end(JSON.stringify(result));
      } catch (err) {
        res.statusCode = 400;
        res.end(JSON.stringify({ ok: false, message: err?.message || 'Error procesando el enlace.' }));
      }
    });
  };

  return {
    name: 'local-extract-api',
    configureServer(server) {
      attach(server.middlewares);
    },
    configurePreviewServer(server) {
      attach(server.middlewares);
    },
  };
}

export default defineConfig({
  plugins: [react(), localExtractMiddleware()],
  build: {
    outDir: 'dist',
    emptyOutDir: true,
  },
});
