import './globals.css';
import AppShell from '@/components/AppShell';

export const metadata = {
  title: 'Tool Store',
  description: 'Master storage → Active store → Shop floor tool maintenance',
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body className="bg-slate-100 text-slate-900 antialiased">
        <AppShell>{children}</AppShell>
      </body>
    </html>
  );
}
