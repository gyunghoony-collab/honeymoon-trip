import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'
import { cpSync } from 'node:fs'

// PDF 뷰어(pdf.js)가 한글 등 글꼴 정보를 읽는 파일들을 dist/pdfjs 로 복사
const pdfjsAssets = () => ({
  name: 'copy-pdfjs-assets',
  apply: 'build' as const,
  writeBundle() {
    for (const dir of ['cmaps', 'standard_fonts']) cpSync(`node_modules/pdfjs-dist/${dir}`, `dist/pdfjs/${dir}`, { recursive: true })
  },
})

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    pdfjsAssets(),
    VitePWA({
      registerType: 'prompt',
      injectRegister: false,
      includeAssets: ['icon.svg', 'apple-touch-icon.png'],
      manifest: {
        id: '/',
        name: 'Two Tickets',
        short_name: 'Two Tickets',
        description: '우리 둘의 모든 여행 · 일정·예약·준비물',
        lang: 'ko',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#F7F3EE',
        theme_color: '#F7F3EE',
        icons: [
          { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: '/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
        // 구글맵 등에서 "공유 → Two Tickets"을 누르면 장소가 바로 들어옵니다 (안드로이드)
        share_target: {
          action: '/share',
          method: 'GET',
          params: { title: 'title', text: 'text', url: 'url' },
        },
        shortcuts: [
          { name: '오늘', url: '/?tab=today', icons: [{ src: '/icon-192.png', sizes: '192x192' }] },
          { name: '예약 보기', url: '/?tab=bookings', icons: [{ src: '/icon-192.png', sizes: '192x192' }] },
        ],
      },
      workbox: {
        // 알림 받기·누르기 처리 (public/push-sw.js)
        importScripts: ['/push-sw.js'],
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/^\/api\//, /^\/family\//, /^\/\.well-known\//, /\.apk$/],
        globPatterns: ['**/*.{js,mjs,css,html,svg,png,woff2}'],
        globIgnores: ['pdfjs/**'],
        maximumFileSizeToCacheInBytes: 3 * 1024 * 1024,
        cleanupOutdatedCaches: true,
        runtimeCaching: [
          {
            // PDF 뷰어의 글꼴 정보: 한 번 쓰면 인터넷 없이도
            urlPattern: /\/pdfjs\/(cmaps|standard_fonts)\//,
            handler: 'CacheFirst',
            options: { cacheName: 'pdfjs-assets', cacheableResponse: { statuses: [200] }, expiration: { maxEntries: 200 } },
          },
          {
            // 한 번 본 지도 조각은 오프라인에서도 보이게
            urlPattern: /^https:\/\/([a-d]\.basemaps\.cartocdn\.com|tile\.openstreetmap\.org)\/.*/,
            handler: 'CacheFirst',
            options: {
              cacheName: 'map-tiles',
              cacheableResponse: { statuses: [200] },
              expiration: { maxEntries: 8000, maxAgeSeconds: 60 * 60 * 24 * 120 },
            },
          },
        ],
      },
    }),
  ],
  server: { proxy: { '/api': 'http://localhost:8787' } },
  build: { target: 'es2022', chunkSizeWarningLimit: 900 },
})
