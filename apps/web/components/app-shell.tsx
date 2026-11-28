'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, type ReactNode } from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';
import { useSession } from '../lib/use-session';

const NAV = [
  { href: '/missions', label: 'Missions' },
  { href: '/demo', label: 'Offline preview' },
];

/** Signed-in layout. Redirects to sign-in when there is no session. */
export function AppShell({ crumb, children }: { crumb: ReactNode; children: (session: Session) => ReactNode }) {
  const session = useSession();
  const router = useRouter();
  const pathname = usePathname();
  useEffect(() => { if (session === null) router.replace('/'); }, [session, router]);

  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand"><span className="brand__mark" aria-hidden>◆</span><span>Agent<span className="brand__light">Verse</span></span></div>
        <div className="sidebar__section">Workspace</div>
        <nav className="nav" aria-label="Main">
          {NAV.map((item) => (
            <Link key={item.href} href={item.href} className={`nav__item${pathname.startsWith(item.href) ? ' nav__item--active' : ''}`}>
              <span>{item.label}</span>
            </Link>
          ))}
        </nav>
        <div className="sidebar__bottom">
          <span className="sidebar__live" />
          <span className="truncate">{session?.user.email ?? ''}</span>
        </div>
      </aside>
      <main className="main">
        <header className="topbar">
          <div className="breadcrumb">{crumb}</div>
          <div className="topbar__right">
            <span>Solana devnet only</span>
            <span className="topbar__divider" />
            {session && <button className="button button--quiet" onClick={() => void supabase().auth.signOut()}>Sign out</button>}
          </div>
        </header>
        <div className="content">
          {session ? children(session) : <p className="muted" role="status">Loading session…</p>}
        </div>
      </main>
    </div>
  );
}
