import type { Metadata, Viewport } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'TipHarvest — Verified Free Tips',
  description: 'Scan user-approved betting sites for explicitly marked free-tip sections.',
  manifest: '/manifest.webmanifest'
};

export const viewport: Viewport = { themeColor: '#c7ff3d', width: 'device-width', initialScale: 1 };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}
