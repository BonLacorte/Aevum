import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Aevum — Your account',
  description: 'Your personal Aevum account and profile.',
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
