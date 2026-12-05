import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import path from 'path'
import { principlesPagesPlugin } from './vite-plugin-principles-pages'
import { contactEmailGuardPlugin } from './vite-plugin-contact-email-guard'

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    principlesPagesPlugin(),
    contactEmailGuardPlugin(),
  ],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, '.'),
    },
  },
  server: {
    watch: {
      ignored: ['**/sample/**'],
    },
  },
})
