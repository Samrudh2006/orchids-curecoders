import fs from 'fs';
import path from 'path';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from 'tailwindcss';
import autoprefixer from 'autoprefixer';

export default defineConfig(({ mode }) => {
    const env = loadEnv(mode, '.', '');
    // The same build serves two hosts: the live one at the domain root, and
    // the GitHub Pages mirror under /<repo>/. The mirror passes VITE_BASE.
    const base = process.env.VITE_BASE || env.VITE_BASE || '/';
    return {
      base,
      server: {
        port: 3000,
        host: '0.0.0.0',
        // The key keeps its trailing slash on purpose: Vite matches a proxy key
        // by string prefix, so '/api' also swallows the '/apis' page and makes
        // `vite preview` answer that page with a 500 from the API port. The
        // deployed rewrites in vercel.json use '/api/(.*)', which never
        // matches the page, so this only ever bites a local server.
        proxy: {
          '/api/': {
            target: 'http://localhost:3001',
            changeOrigin: true
          }
        }
      },
      plugins: [
        react(),
        {
          name: 'prefix-public-assets-with-base',
          apply: 'build',
          transform(code: string) {
            if (base === '/') return null;
            const prefix = base.replace(/\/$/, '');
            const names = fs
              .readdirSync(path.resolve(__dirname, 'public'))
              .filter((name) => !/^(test\.html|sw\.js|robots\.txt|sitemap\.xml|llms\.txt|manifest\.json)$/.test(name))
              .map((name) => name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
            if (names.length === 0) return null;
            const pattern = new RegExp(`(["'\`])/(${names.join('|')})|, /(${names.join('|')})`, 'g');
            const next = code.replace(pattern, (match, quote, first, later) =>
              quote ? `${quote}${prefix}/${first}` : `, ${prefix}/${later}`,
            );
            return next === code ? null : { code: next, map: null };
          },
        },
      ],
      // PostCSS plugins are declared here, not left to config discovery: on a
      // Vercel build the search can walk past the project and load the
      // builder's own postcss config, which needs packages this project does
      // not have.
      css: {
        postcss: {
          plugins: [tailwindcss(), autoprefixer()],
        },
      },
      test: {
        environment: 'jsdom',
        setupFiles: './vitest.setup.ts',
        css: true
      },
      // API keys are never inlined into the client bundle; LLM calls go through server.js.
      define: {},
      resolve: {
        alias: {
          '@': path.resolve(__dirname, '.'),
        }
      },
      build: {
        target: 'esnext',
        minify: 'esbuild',
        cssMinify: true,
        rollupOptions: {
          output: {
            manualChunks: (id) => {
              if (!id.includes('node_modules')) return;
              // Only the framework goes in the chunk the first paint downloads.
              // Everything else stays in the chunk that imports it, so libraries
              // used by one lazy route or one export button are not pulled into
              // the initial download.
              if (/node_modules\/(react|react-dom|react-router|react-router-dom|scheduler)\//.test(id)) {
                return 'vendor';
              }
              if (id.includes('chart.js') || id.includes('chartjs-adapter')) {
                return 'charts';
              }
            }
          }
        },
        chunkSizeWarningLimit: 1000
      },
      optimizeDeps: {
        include: ['react', 'react-dom', 'react-router-dom']
      }
    };
});
