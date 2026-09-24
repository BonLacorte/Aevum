import { Chat } from '../components/chat';

export default function HomePage() {
  return (
    <main className="chat-main">
      <header className="brand">
        <span className="brand-mark" aria-hidden="true">
          a
        </span>
        Aevum
      </header>
      <Chat />
    </main>
  );
}
