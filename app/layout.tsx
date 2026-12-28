import type { Metadata, Viewport } from 'next';
import './globals.css';
import { AppRoot } from '@/components/kit/app-root';

export const metadata: Metadata = {
  title: 'Trading UI kit',
  description: 'Trading screens running on sample data made for demo.',
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#101117',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className="dark font-sans">
        <AppRoot>{children}</AppRoot>
      </body>
    </html>
  );
}
