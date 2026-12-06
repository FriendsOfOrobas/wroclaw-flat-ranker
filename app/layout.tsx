import type { Metadata, Viewport } from 'next';
import { IBM_Plex_Sans } from 'next/font/google';
import Link from 'next/link';
import './globals.css';

const font = IBM_Plex_Sans({ subsets: ['latin', 'latin-ext'], weight: ['400', '500', '700'], variable: '--font' });

export const metadata: Metadata = { title: 'Wrocław Flat Ranker', description: 'Ranking mieszkań na sprzedaż we Wrocławiu' };
export const viewport: Viewport = { width: 'device-width', initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pl" className={font.variable}>
      <body>
        <nav>
          <b>Wrocław Flat Ranker</b>
          <Link href="/">Ranking</Link>
          <Link href="/mapa">Mapa</Link>
          <Link href="/wykresy">Wykresy</Link>
        </nav>
        <main>{children}</main>
      </body>
    </html>
  );
}
