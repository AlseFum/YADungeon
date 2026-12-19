import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

// 浏览器端入口：web/。
export default defineConfig({
  plugins: [vue()],
  server: {
    // 默认允许局域网访问；需要收回到本机时用 YD_HOST=127.0.0.1。
    host: process.env.YD_HOST || '0.0.0.0',
    port: 6013,
    strictPort: true,
    allowedHosts: true,
    // 本机直接连 dev server 时用同源 ws；只有通过端口隧道访问时才需要 YD_HMR_PORT。
    hmr: process.env.YD_HMR_PORT ? { clientPort: Number(process.env.YD_HMR_PORT) } : true,
    // dev 冷启动时预转换首屏模块，避免第一次打开被 SFC / CSS 转换拖慢。
    warmup: {
      clientFiles: [
        './web/main.js',
        './web/App.vue',
        './web/session/game.js',
        './web/session/settings.js',
        './web/screens/TitleScreen.vue',
        './web/screens/GameScreen.vue',
        './web/components/*.vue'
      ]
    }
  },
  preview: {
    host: process.env.YD_HOST || '0.0.0.0',
    port: 6013,
    strictPort: true,
    allowedHosts: true
  },
  build: { target: 'es2022' }
})
