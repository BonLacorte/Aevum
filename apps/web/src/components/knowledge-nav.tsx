'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
export function KnowledgeNav() {
  const pathname = usePathname();
  const items = [
    ['/today', 'Today'],
    ['/', 'Chat'],
    ['/memories', 'Memories'],
    ['/journal', 'Journal'],
    ['/goals', 'Goals'],
    ['/projects', 'Projects'],
    ['/timeline', 'Timeline'],
    ['/search', 'Search'],
    ['/account', 'Account'],
  ];
  return (
    <nav className="knowledge-nav" aria-label="Aevum navigation">
      {items.map(([href, label]) => (
        <Link
          key={href}
          href={href!}
          aria-current={pathname === href ? 'page' : undefined}
        >
          {label}
        </Link>
      ))}
    </nav>
  );
}
