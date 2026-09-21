import { ApiStatus } from '../components/api-status';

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
        <p className="eyebrow">Phase 0 · Repository foundation</p>
        <h1>A place to begin.</h1>
        <p className="description">
          The foundation for your personal life operating system.
        </p>
      </section>
      <ApiStatus />
      <footer>Local development · Foundation checks</footer>
    </main>
  );
}
