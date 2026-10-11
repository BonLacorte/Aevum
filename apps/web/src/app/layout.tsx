import type { Metadata } from 'next';
import { headers } from 'next/headers';
import './globals.css';
import { KnowledgeNav } from '../components/knowledge-nav';
import { PrivacyBoundary } from '../components/privacy-boundary';

export const metadata: Metadata = {
  title: 'Aevum — Your space',
  description: 'Your personal conversations, account and profile.',
};

export default async function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  await headers(); // Next bootstrap scripts need a request-specific CSP nonce.
  return (
    <html lang="en">
      <body>
        <a className="skip-link" href="#main-content">
          Skip to content
        </a>
        <div className="global-knowledge-nav">
          <KnowledgeNav />
        </div>
        <div id="main-content" tabIndex={-1}>
          <PrivacyBoundary>{children}</PrivacyBoundary>
        </div>
      </body>
    </html>
  );
}
