import { defineConfig, loadEnv } from 'vite';

// 本機 dev：把 /api/finmind 交給 api/finmind.ts（與 Vercel 上同一支程式）
export default defineConfig(({ mode }) => {
  Object.assign(process.env, loadEnv(mode, process.cwd(), ''));
  return {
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
      },
    }],
  };
});
