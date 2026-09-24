import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Aevum — Your space',
  description: 'Your personal conversations, account and profile.',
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
