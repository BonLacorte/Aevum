import type { Metadata } from 'next';
import './globals.css';
import { KnowledgeNav } from '../components/knowledge-nav';
import { PrivacyBoundary } from '../components/privacy-boundary';

export const metadata: Metadata = {
  title: 'Aevum — Your space',
  description: 'Your personal conversations, account and profile.',
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>
        <div className="global-knowledge-nav">
          <KnowledgeNav />
        </div>
        <PrivacyBoundary>{children}</PrivacyBoundary>
      </body>
    </html>
  );
}
