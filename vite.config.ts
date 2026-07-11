import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    watch: {
      // .amplify/artifacts 配下は生成物が大量にあり、inotify の監視上限(ENOSPC)に達するため除外
      ignored: ['**/.amplify/**', '**/amplify/**', '**/.obsidian/**'],
    },
  },
})
