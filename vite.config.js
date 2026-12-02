import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  base: '/tarkov-builds/',
  plugins: [react()],
})
