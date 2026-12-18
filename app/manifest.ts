import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'TipHarvest — Verified Free Tips',
    short_name: 'TipHarvest',
    description: 'Scan user-approved sources for verified free betting tips.',
    start_url: '/',
    display: 'standalone',
    background_color: '#08110f',
    theme_color: '#c7ff3d',
    orientation: 'portrait',
    icons: [
      { src: '/favicon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'maskable' }
    ]
  };
}
