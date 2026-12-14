import { defineConfig } from 'vite';

// Relative asset paths so dist/ works from any folder: itch.io, GitHub Pages, or an Android (Capacitor) app.
export default defineConfig({ base: './' });
