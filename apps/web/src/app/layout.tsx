import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Aevum — Foundation',
  description: 'Aevum local development foundation and API connectivity check.',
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
