import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [react()],
  // The shared MUI + React core chunk is ~520 kB raw (~170 kB gzip); DataGrid pages are already lazy-loaded.
  build: { chunkSizeWarningLimit: 600 },
})
