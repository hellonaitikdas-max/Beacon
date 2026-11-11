import { useEffect, useState, type ReactNode } from 'react';
import * as PopoverPrimitive from '@radix-ui/react-popover';
import { Link, useLocation } from 'wouter';
import { useClerk } from '@clerk/react';
import { Car, ChevronDown, Globe2, LogOut, Lock, MessageSquare, Users } from 'lucide-react';
import type { Institution, Member } from '@workspace/api-client-react';
import { Wordmark, RoleTag, SystemStatus } from '@/components/brand';
import { canManage } from '@/lib/beacon';
import { NotificationBell } from '@/components/notification-bell';
import { ThemeToggle } from '@/components/theme-toggle';
import { travelAllowed } from '@/lib/travel';

const basePath = import.meta.env.BASE_URL.replace(/\/$/, '');

const COMMUNITY = [
  { href: '/workspace/community', label: 'Campus chat', short: 'Chat', icon: MessageSquare, test: 'chat' },
  { href: '/workspace/external-events', label: 'External events board', short: 'External', icon: Globe2, test: 'external' },
  { href: '/workspace/groups', label: 'WhatsApp groups', short: 'Groups', icon: Users, test: 'groups' },
  { href: '/workspace/travel', label: 'Travel', short: 'Travel', icon: Car, test: 'travel' },
] as const;

function initials(name: string) {
  return name.split(/\s+/).filter(Boolean).map((p) => p[0]).slice(0, 2).join('').toUpperCase() || 'ME';
}

function CommunityMenu({ member, isActive }: { member: Member; isActive: (href: string) => boolean }) {
  const [open, setOpen] = useState(false);
  const [loc] = useLocation();
  useEffect(() => { setOpen(false); }, [loc]);
  const anyActive = COMMUNITY.some((c) => isActive(c.href));
  return (
    <PopoverPrimitive.Root open={open} onOpenChange={setOpen}>
      <PopoverPrimitive.Trigger asChild>
        <button type="button" aria-label="Community" className={`h-9 px-2.5 inline-flex items-center gap-1.5 border mono text-[11px] tracking-[0.06em] snap ${open || anyActive ? 'bg-[#111] text-[#f6f5f0] border-[#111]' : 'border-[#d8d6d0] hover:bg-[#111] hover:text-[#f6f5f0] hover:border-[#111]'}`} data-testid="button-community-menu">
          <Users size={15} /><span className="hidden sm:inline">COMMUNITY</span><ChevronDown size={13} className="hidden sm:inline" />
        </button>
      </PopoverPrimitive.Trigger>
      <PopoverPrimitive.Portal>
        <PopoverPrimitive.Content align="end" sideOffset={8} collisionPadding={12} className="z-50 w-[min(300px,calc(100vw-24px))] border border-[#111] bg-white snap-in" data-testid="panel-community-menu">
          <div className="bg-[#111] text-[#f6f5f0] h-9 px-4 flex items-center mono text-[11px] tracking-[0.1em]">COMMUNITY</div>
          <nav aria-label="Community">
            {COMMUNITY.map((c, i) => {
              const Icon = c.icon;
              const locked = c.href === '/workspace/travel' && !travelAllowed(member);
              return (
                <Link key={c.href} href={c.href} data-active={isActive(c.href)} className={`accent-bar flex items-center gap-3 px-4 h-12 border-b last:border-b-0 border-[#d8d6d0] snap ${isActive(c.href) ? 'bg-[#f6f5f0] font-semibold' : 'hover:bg-[#f6f5f0]'}`} data-testid={`link-community-${c.test}`}>
                  <span className="mono text-[11px] text-[#ff3b00]">C{i + 1}</span><Icon size={15} /><span className="text-[14px]">{c.label}</span>
                  {locked && <Lock size={12} className="ml-auto text-[#9a9890]" aria-label="Restricted" />}
                </Link>
              );
            })}
          </nav>
        </PopoverPrimitive.Content>
      </PopoverPrimitive.Portal>
    </PopoverPrimitive.Root>
  );
}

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
    { href: '/workspace/review', label: 'Faculty review', show: manage },
    { href: '/workspace/venues', label: 'Venues', show: manage },
    { href: '/workspace/invites', label: 'Invite codes', show: manage },
    { href: '/workspace/members', label: 'Members', show: manage },
  ].filter((n) => n.show);
  const nav = all.map((n, i) => ({ ...n, n: String(i + 1).padStart(2, '0') }));
  const isActive = (href: string) =>
    loc === href ||
    (href === '/workspace/my-events' && (loc === '/workspace/events/new' || loc.endsWith('/edit') || loc.endsWith('/participants'))) ||
    (href === '/workspace/travel' && /^\/workspace\/travel\/\d+$/.test(loc)) ||
    (href === '/workspace/discover' && (/^\/workspace\/events\/\d+$/.test(loc) || /^\/workspace\/teams(\/\d+)?$/.test(loc)));
  const profileActive = loc === '/workspace/profile';

  return (
    <div className="min-h-[100dvh] bg-[#f6f5f0]">
      <header className="sticky top-0 z-40 h-14 bg-[#f6f5f0] border-b border-[#d8d6d0] flex md:grid md:grid-cols-12" data-testid="bar-workspace-top">
        <div className="md:col-span-3 lg:col-span-2 flex items-center px-4 md:px-5 md:border-r border-[#d8d6d0] min-w-0"><Wordmark href="/workspace" /></div>
        <div className="md:col-span-9 lg:col-span-10 flex-1 flex items-center justify-end gap-1.5 sm:gap-2 px-3 md:px-5 min-w-0">
          <div className="hidden md:block mr-auto min-w-0 mono text-[11px] tracking-[0.06em] text-[#52524e] truncate" data-testid="text-top-institution">{institution.name.toUpperCase()} / {institution.domain}</div>
          <div className="xl:hidden"><CommunityMenu member={member} isActive={isActive} /></div>
          <NotificationBell />
          <ThemeToggle compact />
          <Link href="/workspace/profile" aria-label="My membership" title="My membership" aria-current={profileActive ? 'page' : undefined}
            className={`h-9 w-9 shrink-0 inline-flex items-center justify-center mono text-[11px] font-bold border snap ${profileActive ? 'bg-[#ff3b00] text-white border-[#ff3b00]' : 'bg-[#111] text-[#f6f5f0] border-[#111] hover:bg-[#ff3b00] hover:border-[#ff3b00]'}`}
            data-testid="link-profile-icon">
            {initials(member.name)}
          </Link>
        </div>
      </header>
      <div className="md:grid md:grid-cols-12">
        <aside className="md:col-span-3 lg:col-span-2 md:border-r border-[#d8d6d0] md:sticky md:top-14 md:h-[calc(100dvh-56px)] md:overflow-y-auto flex flex-col bg-[#f6f5f0] z-30 min-w-0">
          <div className="hidden md:block px-5 py-5 border-b border-[#d8d6d0]">
            <div className="eyebrow">Institution</div>
            <div className="text-[17px] font-bold tracking-[-0.02em] leading-tight mt-2" data-testid="text-sidebar-institution">{institution.name}</div>
            <div className="mono text-[11px] text-[#52524e] mt-1">{institution.domain}</div>
          </div>
          <nav aria-label="Workspace" className="flex md:flex-col overflow-x-auto md:overflow-x-visible md:shrink-0 border-b md:border-b-0 border-[#d8d6d0]">
            {nav.map((n) => {
              const active = isActive(n.href);
              return (
                <Link key={n.href} href={n.href} data-active={active} aria-current={active ? 'page' : undefined}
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
            <div className="px-5 py-4" data-testid="panel-sidebar-identity">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-[14px] truncate" data-testid="text-sidebar-member">{member.name}</span>
                <RoleTag role={member.role} />
              </div>
              <div className="mono text-[10.5px] text-[#52524e] muted-ink mt-1 truncate">{member.email}</div>
            </div>
            <button onClick={() => signOut({ redirectUrl: basePath || '/' })}
              className="w-full h-12 flex items-center gap-3 px-5 border-t border-[#d8d6d0] mono text-[11px] tracking-[0.08em] cell-invert" data-testid="button-sign-out">
              <LogOut size={13} /> SIGN OUT
            </button>
            <div className="px-5 h-10 flex items-center border-t border-[#d8d6d0]"><SystemStatus compact /></div>
          </div>
        </aside>
        <main className="md:col-span-9 lg:col-span-10 xl:col-span-8 min-w-0">
          {children}
          <div className="md:hidden border-t border-[#d8d6d0] mt-10">
            <button onClick={() => signOut({ redirectUrl: basePath || '/' })} className="w-full h-12 flex items-center gap-3 px-5 mono text-[11px] tracking-[0.08em] cell-invert" data-testid="button-sign-out-mobile">
              <LogOut size={13} /> SIGN OUT
            </button>
          </div>
        </main>
        <aside aria-label="Community" className="hidden xl:flex xl:col-span-2 flex-col border-l border-[#d8d6d0] sticky top-14 h-[calc(100dvh-56px)] overflow-y-auto bg-[#f6f5f0]" data-testid="rail-community">
          <div className="px-5 pt-6 pb-4 border-b border-[#111]">
            <div className="mono text-[10px] tracking-[0.14em] text-[#ff3b00]">C / CAMPUS</div>
            <h2 className="text-[22px] font-extrabold tracking-[-0.03em] mt-1">Community</h2>
          </div>
          <nav aria-label="Community links">
            {COMMUNITY.map((c, i) => {
              const Icon = c.icon;
              const active = isActive(c.href);
              const locked = c.href === '/workspace/travel' && !travelAllowed(member);
              return (
                <Link key={c.href} href={c.href} data-active={active} aria-current={active ? 'page' : undefined}
                  className={`accent-bar flex items-center gap-3 px-5 h-14 border-b border-[#d8d6d0] snap ${active ? 'bg-white font-semibold' : 'hover:bg-[#111] hover:text-[#f6f5f0]'}`}
                  data-testid={`link-nav-community-${c.test}`}>
                  <span className="mono text-[11px] text-[#ff3b00]">C{i + 1}</span><Icon size={15} className="shrink-0" />
                  <span className="text-[14px] leading-tight">{c.label}</span>
                  {locked && <Lock size={12} className="ml-auto shrink-0 opacity-60" aria-label="Restricted" />}
                </Link>
              );
            })}
          </nav>
          <p className="px-5 py-4 mt-auto text-[12px] text-[#52524e] leading-snug">Chat, outside events, verified groups and shared rides for your campus.</p>
        </aside>
      </div>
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
