import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

// The shop name in index.html (tab title, share previews) follows VITE_BRAND_NAME, like the app.
const brandHtml = (brand) => ({
  name: 'brand-html',
  transformIndexHtml: (html) => (brand && brand !== 'Print-N-Gift' ? html.split('Print-N-Gift').join(brand) : html),
});

export default defineConfig(({ mode }) => ({
  plugins: [react(), brandHtml(String(loadEnv(mode, process.cwd(), '').VITE_BRAND_NAME || '').trim())],
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://localhost:5000',
        changeOrigin: true,
      },
    },
  },
  build: {
    target: 'esnext',
    minify: 'esbuild',
    cssCodeSplit: true,
    sourcemap: false,
    rollupOptions: {
      output: {
        manualChunks: {
          'react-vendor': ['react', 'react-dom', 'react-router-dom'],
          'icons': ['lucide-react'],
        },
      },
    },
  },
}));
