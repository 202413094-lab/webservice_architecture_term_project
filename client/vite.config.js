// 출처: 과제 1 frontend-vue/vite.config.js (/api 프록시)
// 변경: API 서버 포트 3000. 배포 때는 Express가 dist를 직접 제공하므로 프록시가 필요 없다 (가정 A1)
import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';

export default defineConfig({
  plugins: [vue()],
  server: { port: 5173, strictPort: true, proxy: { '/api': 'http://127.0.0.1:3000' } },
  preview: { port: 4173, strictPort: true, proxy: { '/api': 'http://127.0.0.1:3000' } },
});
