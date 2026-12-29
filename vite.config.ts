import { defineConfig } from 'vitest/config';
import type { Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { staticMathmlPlugin } from './src/utils/staticMathPlugin';

const KATEX_CSS_RE = /\/katex\/dist\/katex(?:\.min)?\.css$/;
const FONT_FACE_BLOCK_RE = /@font-face\s*\{[^}]*\}/g;
const WOFF2_SOURCE_RE =
  /url\([^)]*\.woff2(?:[?#][^)]*)?\)\s*format\(["']woff2["']\)/gi;

function katexWoff2SwapPlugin(): Plugin {
  return {
    name: 'katex-woff2-swap',
    enforce: 'pre',
    transform(code, id) {
      const normalizedId = id.replace(/\\/g, '/').split('?')[0];
      if (!KATEX_CSS_RE.test(normalizedId)) {
        return null;
      }

      const transformed = code.replace(FONT_FACE_BLOCK_RE, (block) => {
        let updated = block.replace(/font-display\s*:\s*block\b/g, 'font-display:swap');
        updated = updated.replace(/src\s*:\s*([^;}]+)/, (srcDecl, srcValue: string) => {
          const woff2Sources = srcValue.match(WOFF2_SOURCE_RE);
          if (!woff2Sources || woff2Sources.length === 0) {
            return srcDecl;
          }
          return `src:${woff2Sources.join(',')}`;
        });
        return updated;
      });

      return { code: transformed, map: null };
    },
  };
}

export default defineConfig({
  base: process.env.VITE_BASE_PATH ?? '/',
  plugins: [staticMathmlPlugin(), katexWoff2SwapPlugin(), react(), tailwindcss()],
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) {
            return undefined;
          }
          if (id.includes('/katex/')) {
            return 'katex';
          }
          if (
            id.includes('/react/') ||
            id.includes('/react-dom/') ||
            id.includes('/scheduler/')
          ) {
            return 'react';
          }
          return undefined;
        },
      },
    },
  },
  test: {
    environment: 'jsdom',
    globals: false,
    setupFiles: './src/test/setup.ts',
  },
});
