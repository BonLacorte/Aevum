import Link from 'next/link';
export function KnowledgeNav() {
  return (
    <nav className="knowledge-nav" aria-label="Aevum navigation">
      <Link href="/today">Today</Link>
      <Link href="/">Chat</Link>
      <Link href="/memories">Memories</Link>
      <Link href="/journal">Journal</Link>
      <Link href="/goals">Goals</Link>
      <Link href="/projects">Projects</Link>
      <Link href="/timeline">Timeline</Link>
      <Link href="/search">Search</Link>
      <Link href="/account">Account</Link>
    </nav>
  );
}
