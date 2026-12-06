import type { Metadata, Viewport } from 'next';
import Link from 'next/link';
import './globals.css';

export const metadata: Metadata = { title: 'Wrocław Flat Ranker', description: 'Ranking mieszkań na sprzedaż we Wrocławiu' };
export const viewport: Viewport = { width: 'device-width', initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pl">
      <body>
        <nav>
          <b>Wrocław Flat Ranker</b>
          <Link href="/">Ranking</Link>
          <Link href="/mapa">Mapa</Link>
        </nav>
        <main>{children}</main>
      </body>
    </html>
  );
}
