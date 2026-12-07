import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { resolve } from 'path';

export default defineConfig({
  plugins: [react()],
  base: './',
  build: {
    outDir: 'dist',
    rollupOptions: {
      input: {
        control: resolve(__dirname, 'control.html'),
        stage: resolve(__dirname, 'stage.html')
      }
    }
  }
});
