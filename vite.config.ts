import { defineConfig, loadEnv } from 'vite';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

// 本機 dev：/api/finmind 交給 api/finmind.ts（與 Vercel 上同一支程式）；
// /api/screen 優先讀本機 data/screen.json（跑過 build-snapshot 時），否則轉送正式來源。
export default defineConfig(({ mode }) => {
  Object.assign(process.env, loadEnv(mode, process.cwd(), ''));
  return {
    build: {
      rollupOptions: { input: { main: resolve(__dirname, 'index.html'), screen: resolve(__dirname, 'screen.html') } },
    },
    plugins: [{
      name: 'local-api',
      configureServer(server) {
        server.middlewares.use('/api/finmind', async (req, res) => {
          const mod = await server.ssrLoadModule('/api/finmind.ts');
          const r: Response = await mod.GET(new Request('http://localhost' + req.originalUrl));
          res.statusCode = r.status;
          r.headers.forEach((v, k) => res.setHeader(k, v));
          res.end(await r.text());
        });
        server.middlewares.use('/api/screen', async (_req, res) => {
          if (existsSync('data/screen.json')) {
            res.setHeader('content-type', 'application/json; charset=utf-8');
            return res.end(readFileSync('data/screen.json'));
          }
          const mod = await server.ssrLoadModule('/api/screen.ts');
          const r: Response = await mod.GET();
          res.statusCode = r.status;
          r.headers.forEach((v, k) => res.setHeader(k, v));
          res.end(await r.text());
        });
      },
    }],
  };
});
