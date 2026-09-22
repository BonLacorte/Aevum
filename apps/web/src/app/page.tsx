import { ApiStatus } from '../components/api-status';
import { Account } from '../components/account';

export default function HomePage() {
  return (
    <main>
      <header className="brand">
        <span className="brand-mark" aria-hidden="true">
          a
        </span>
        Aevum
      </header>
      <section className="intro">
        <p className="eyebrow">Your personal space</p>
        <h1>A place to begin.</h1>
        <p className="description">
          The foundation for your personal life operating system.
        </p>
      </section>
      <Account />
      <details className="connection-details">
        <summary>Connection status</summary>
        <ApiStatus />
      </details>
      <footer>Aevum · Account and profile</footer>
    </main>
  );
}
