import { defineConfig, loadEnv } from 'vite';

export default defineConfig(({ command, mode, isPreview }) => {
  if (command !== 'serve' || isPreview) return {};
  const env = loadEnv(mode, process.cwd(), 'HOMBAN_');
  const target = new URL(env.HOMBAN_DJANGO_ORIGIN || 'http://127.0.0.1:8000');
  if (!['http:', 'https:'].includes(target.protocol) || !['127.0.0.1', 'localhost'].includes(target.hostname) ||
      target.username || target.password || target.pathname !== '/' || target.search || target.hash) {
    throw new Error('HOMBAN_DJANGO_ORIGIN must be a loopback HTTP(S) origin without credentials or a path');
  }
  const slug = env.HOMBAN_DEV_WORKSPACE_SLUG?.trim();
  if (slug && !/^[a-zA-Z0-9_-]{1,100}$/.test(slug)) throw new Error('Invalid HOMBAN_DEV_WORKSPACE_SLUG');
  return { server: {
    host: '127.0.0.1', port: 5173, strictPort: true,
    proxy: { '/api/': {
      target: target.origin, changeOrigin: false, followRedirects: false,
      configure(proxy) {
        proxy.on('proxyReq', request => {
          // Server-side dev configuration only. Never forward a browser-selected tenant.
          request.removeHeader('X-Workspace-Slug');
          if (slug) request.setHeader('X-Workspace-Slug', slug);
        });
      },
    } },
  } };
});
