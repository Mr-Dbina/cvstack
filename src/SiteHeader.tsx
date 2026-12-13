import type { ReactNode } from 'react';
import logo from './assets/cvstack-logo.png';

const PAGES = [
  { href: '#/', name: 'CVs' },
  { href: '#/letters', name: 'Cover letters' },
  { href: '#/applications', name: 'Applications' },
] as const;

interface Props {
  current: (typeof PAGES)[number]['name'];
  accountBar: ReactNode;
}

export function SiteHeader({ current, accountBar }: Props) {
  return (
    <header className="list-header">
      <p className="brand">
        <img src={logo} alt="" width={64} height={64} />
        CV Stack
      </p>
      <nav className="site-nav" aria-label="Main">
        {PAGES.map(({ href, name }) => (
          <a key={href} href={href} aria-current={name === current ? 'page' : undefined}>
            {name}
          </a>
        ))}
      </nav>
      {accountBar}
    </header>
  );
}
