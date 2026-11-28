import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  resolve: {
    // One copy of each, even though the packages are linked from ../
    dedupe: ['react', 'react-dom', 'maplibre-gl', '@swafy/map-core'],
  },
  server: {
    // The linked packages live outside this folder.
    fs: { allow: ['../..'] },
  },
});
