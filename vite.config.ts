import fs from 'fs';
import path from 'path';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from 'tailwindcss';
import autoprefixer from 'autoprefixer';

export default defineConfig(({ mode }) => {
    const env = loadEnv(mode, '.', '');
    // The same build serves two hosts: Vercel at the domain root, and the
    // GitHub Pages mirror under /<repo>/. The mirror passes VITE_BASE so its
    // asset URLs and router basename line up; Vercel builds keep the root.
    const base = process.env.VITE_BASE || env.VITE_BASE || '/';
    return {
      base,
      server: {
        port: 3000,
        host: '0.0.0.0',
        proxy: {
          '/api': {
            target: 'http://localhost:3001',
            changeOrigin: true
          }
        }
      },
      plugins: [
        react(),
        // Paths written as "/images/..." or "/assistant-avatar.webp" in the
        // source are root-absolute, and Vite only rewrites the ones it resolves
        // through imports. On the GitHub Pages mirror, which serves this build
        // under /orchids-curecoders/, those would point at the root of
        // github.io and 404. Prefix them with the base, using the names that
        // actually exist in public/.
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
            // The quote before the first URL in a srcset, and the comma before
            // every later candidate in the same string.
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
