import Link from 'next/link';
import { Account } from '../../components/account';
export default function AccountPage() {
  return (
    <main>
      <header className="brand">
        <span className="brand-mark" aria-hidden="true">
          a
        </span>
        Aevum
      </header>
      <Link href="/">← Conversations</Link>
      <Account />
    </main>
  );
}
