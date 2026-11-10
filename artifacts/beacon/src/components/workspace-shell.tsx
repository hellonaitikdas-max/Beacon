import type { ReactNode } from 'react';
import { Link, useLocation } from 'wouter';
import { useClerk } from '@clerk/react';
import { LogOut, Lock } from 'lucide-react';
import type { Institution, Member } from '@workspace/api-client-react';
import { Wordmark, RoleTag, SystemStatus } from '@/components/brand';
import { canManage } from '@/lib/beacon';
import { NotificationBell } from '@/components/notification-bell';
import { ThemeToggle } from '@/components/theme-toggle';

const basePath = import.meta.env.BASE_URL.replace(/\/$/, '');

export function WorkspaceShell({ member, institution, children }: { member: Member; institution: Institution; children: ReactNode }) {
  const [loc] = useLocation();
  const { signOut } = useClerk();
  const manage = canManage(member.role);
  const all = [
    { href: '/workspace', label: 'Overview', show: true },
    { href: '/workspace/discover', label: 'Discover', show: true },
    { href: '/workspace/opportunities', label: 'For you', show: true },
    { href: '/workspace/saved-events', label: 'Saved events', show: true },
    { href: '/workspace/my-registrations', label: 'My registrations', show: true },
    { href: '/workspace/my-events', label: 'My events', show: true },
    { href: '/workspace/teams', label: 'Teams', show: true },
    { href: '/workspace/external-events', label: 'External board', show: true },
    { href: '/workspace/travel', label: member.joinedViaCode ? 'Travel' : 'Travel (restricted)', show: true },
    { href: '/workspace/community', label: 'Campus chat', show: true },
    { href: '/workspace/groups', label: 'WhatsApp groups', show: true },
    { href: '/workspace/review', label: 'Faculty review', show: manage },
    { href: '/workspace/invites', label: 'Invite codes', show: manage },
    { href: '/workspace/members', label: 'Members', show: manage },
    { href: '/workspace/profile', label: 'My membership', show: true },
  ].filter((n) => n.show);
  const nav = all.map((n, i) => ({ ...n, n: String(i + 1).padStart(2, '0') }));
  const isActive = (href: string) =>
    loc === href ||
    (href === '/workspace/my-events' && (loc === '/workspace/events/new' || loc.endsWith('/edit') || loc.endsWith('/participants'))) ||
    (href === '/workspace/travel' && /^\/workspace\/travel\/\d+$/.test(loc)) ||
    (href === '/workspace/teams' && /^\/workspace\/teams\/\d+$/.test(loc)) ||
    (href === '/workspace/discover' && /^\/workspace\/events\/\d+$/.test(loc));

  return (
    <div className="min-h-[100dvh] bg-[#f6f5f0] md:grid md:grid-cols-12">
      <aside className="md:col-span-3 lg:col-span-2 md:border-r border-[#d8d6d0] md:sticky md:top-0 md:h-[100dvh] md:overflow-y-auto flex flex-col bg-[#f6f5f0] z-30">
        <div className="h-14 flex items-center justify-between px-5 border-b border-[#d8d6d0]">
          <Wordmark href="/workspace" />
          <div className="flex items-center gap-3"><NotificationBell /><span className="md:hidden"><RoleTag role={member.role} /></span></div>
        </div>
        <div className="px-5 py-3 border-b border-[#d8d6d0]">
          <ThemeToggle className="w-full" />
        </div>
        <div className="hidden md:block px-5 py-5 border-b border-[#d8d6d0]">
          <div className="eyebrow">Institution</div>
          <div className="text-[17px] font-bold tracking-[-0.02em] leading-tight mt-2" data-testid="text-sidebar-institution">{institution.name}</div>
          <div className="mono text-[11px] text-[#52524e] mt-1">{institution.domain}</div>
        </div>
        <nav aria-label="Workspace" className="flex md:flex-col overflow-x-auto md:overflow-x-visible md:shrink-0 border-b md:border-b-0 border-[#d8d6d0]">
          {nav.map((n) => {
            const active = isActive(n.href);
            return (
              <Link key={n.href} href={n.href} data-active={active}
                className={`accent-bar shrink-0 flex items-center gap-3 px-5 h-12 md:h-14 md:border-b border-r md:border-r-0 border-[#d8d6d0] snap ${active ? 'bg-white font-semibold' : 'hover:bg-[#111] hover:text-[#f6f5f0]'}`}
                data-testid={`link-nav-${n.label.toLowerCase().replace(/[()]/g, '').replace(/\s/g, '-')}`}>
                <span className="mono text-[11px] text-[#ff3b00]">{n.n}</span>
                <span className="text-[14px] whitespace-nowrap">{n.label}</span>
              </Link>
            );
          })}
          {!manage && (
            <div className="hidden md:flex items-center gap-2 px-5 h-14 border-b border-[#d8d6d0] text-[#9a9890] mono text-[10.5px] tracking-[0.08em]">
              <Lock size={12} /> ADMIN VIEWS RESTRICTED
            </div>
          )}
        </nav>
        <div className="hidden md:block mt-auto shrink-0 border-t border-[#d8d6d0]">
          <div className="px-5 py-4">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-[14px] truncate" data-testid="text-sidebar-member">{member.name}</span>
              <RoleTag role={member.role} />
            </div>
            <div className="mono text-[10.5px] text-[#52524e] mt-1 truncate">{member.email}</div>
          </div>
          <button onClick={() => signOut({ redirectUrl: basePath || '/' })}
            className="w-full h-12 flex items-center gap-3 px-5 border-t border-[#d8d6d0] mono text-[11px] tracking-[0.08em] cell-invert" data-testid="button-sign-out">
            <LogOut size={13} /> SIGN OUT
          </button>
          <div className="px-5 h-10 flex items-center border-t border-[#d8d6d0]"><SystemStatus compact /></div>
        </div>
      </aside>
      <main className="md:col-span-9 lg:col-span-10 min-w-0">
        {children}
        <div className="md:hidden border-t border-[#d8d6d0] mt-10">
          <button onClick={() => signOut({ redirectUrl: basePath || '/' })} className="w-full h-12 flex items-center gap-3 px-5 mono text-[11px] tracking-[0.08em] cell-invert" data-testid="button-sign-out-mobile">
            <LogOut size={13} /> SIGN OUT
          </button>
        </div>
      </main>
    </div>
  );
}

export function PageHead({ index, eyebrow, title, children }: { index: string; eyebrow: string; title: ReactNode; children?: ReactNode }) {
  return (
    <div className="border-b border-[#d8d6d0] grid-guides">
      <div className="relative z-10 px-5 md:px-10 pt-10 md:pt-14 pb-8 flex flex-col md:flex-row md:items-end justify-between gap-6">
        <div>
          <div className="flex items-center gap-3"><span className="mono text-[11px] text-[#ff3b00]">{index}</span><span className="h-px w-8 bg-[#111]" /><span className="eyebrow">{eyebrow}</span></div>
          <h1 className="text-[40px] md:text-[64px] font-extrabold tracking-[-0.05em] leading-[0.92] mt-5">{title}</h1>
        </div>
        {children}
      </div>
    </div>
  );
}

export function Restricted() {
  return (
    <div className="px-5 md:px-10 py-14">
      <div className="max-w-xl border border-[#111] bg-white" data-testid="panel-restricted">
        <div className="bg-[#e5a000] mono text-[11px] tracking-[0.1em] px-4 py-2 flex items-center gap-2"><Lock size={12} /> RESTRICTED / FACULTY + ADMIN</div>
        <div className="p-6">
          <p className="text-[20px] font-bold tracking-tight">This view is for faculty and admins.</p>
          <p className="text-[15px] text-[#3a3a37] mt-2">Roles are assigned by your institution. Ask an admin if you need access.</p>
          <Link href="/workspace" className="btn btn-line btn-sm mt-5" data-testid="link-back-overview">Back to overview</Link>
        </div>
      </div>
    </div>
  );
}
