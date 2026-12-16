import './globals.css';
import AppShell from '@/components/AppShell';

export const metadata = {
  title: 'Tool Store',
  description: 'Master storage → Active store → Shop floor tool maintenance',
  robots: { index: false, follow: false }, // private internal app
};

export const viewport = { width: 'device-width', initialScale: 1, themeColor: '#0b2a6f' };

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link href="https://fonts.googleapis.com/css2?family=Manrope:wght@400;500;600;700&display=swap" rel="stylesheet" />
      </head>
      <body className="bg-[#f3f6fb] text-slate-900 antialiased">
        <AppShell>{children}</AppShell>
      </body>
    </html>
  );
}