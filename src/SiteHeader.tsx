import { BriefcaseBusiness, FileText, LayoutDashboard, Mail, Settings } from 'lucide-react';
import type { ReactNode } from 'react';
import logo from './assets/cvstack-logo.png';

const DASHBOARD = { href: '#/', name: 'Dashboard', Icon: LayoutDashboard };
const SECTIONS = [
  { href: '#/cvs', name: 'CVs', Icon: FileText },
  { href: '#/applications', name: 'Applications', Icon: BriefcaseBusiness },
  { href: '#/letters', name: 'Cover letters', Icon: Mail },
  { href: '#/settings', name: 'Settings', Icon: Settings },
];

/** The CSS moves the links to the bottom on phones, and hides them there on pages with their own top bar. */
export function SiteHeader({ hash, accountBar }: { hash: string; accountBar: ReactNode }) {
  const current = SECTIONS.find(({ href }) => hash.startsWith(href)) ?? DASHBOARD;
  return (
    <header className="site-header">
      <p className="brand">
        <img src={logo} alt="" width={64} height={64} />
        CV Stack
      </p>
      <nav className="site-nav" aria-label="Main">
        {[DASHBOARD, ...SECTIONS].map(({ href, name, Icon }) => (
          <a key={href} href={href} aria-current={href === current.href ? 'page' : undefined}>
            <Icon aria-hidden />
            {name}
          </a>
        ))}
      </nav>
      {accountBar}
    </header>
  );
}
