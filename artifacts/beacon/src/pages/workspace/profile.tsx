import { useQueryClient } from '@tanstack/react-query';
import { Lock } from 'lucide-react';
import {
  useUpdateMyMode,
  getGetMeQueryKey,
  getGetWorkspaceQueryKey,
  getListMembersQueryKey,
} from '@workspace/api-client-react';
import type { Institution, Member } from '@workspace/api-client-react';
import { useToast } from '@/hooks/use-toast';
import { PageHead } from '@/components/workspace-shell';
import { RoleTag } from '@/components/brand';
import { SkillsEditor } from '@/components/skills-editor';
import { canManage, errMessage, fmtDate, pad } from '@/lib/beacon';

export default function Profile({ me, institution }: { me: Member; institution: Institution }) {
  const qc = useQueryClient();
  const { toast } = useToast();
  const mode = useUpdateMyMode();
  const elevated = canManage(me.role);

  const setMode = (m: 'member' | 'organiser') => {
    if (m === me.role) return;
    mode.mutate({ data: { mode: m } }, {
      onSuccess: () => {
        qc.invalidateQueries({ queryKey: getGetMeQueryKey() });
        qc.invalidateQueries({ queryKey: getGetWorkspaceQueryKey() });
        qc.invalidateQueries({ queryKey: getListMembersQueryKey() });
        toast({ title: m === 'organiser' ? 'Organiser mode on' : 'Member mode on', description: m === 'organiser' ? 'You can now act as a campus organiser.' : 'You are back to standard membership.' });
      },
      onError: (err) => toast({ title: 'Mode change refused', description: errMessage(err), variant: 'destructive' }),
    });
  };

  return (
    <>
      <PageHead index={elevated ? '07' : '04'} eyebrow="Personal membership" title="My membership" />
      <div className="grid grid-cols-1 lg:grid-cols-12">
        <section className="lg:col-span-7 px-5 md:px-10 py-8 lg:border-r border-[#d8d6d0]">
          <div className="border border-[#111] bg-white">
            <div className="bg-[#111] text-[#f6f5f0] px-5 h-10 flex items-center justify-between mono text-[11px] tracking-[0.1em]">
              <span>MEMBER CARD</span><span className="text-[#ff3b00]">#{pad(me.id, 5)}</span>
            </div>
            <div className="p-6">
              <div className="text-[34px] md:text-[44px] font-extrabold tracking-[-0.045em] leading-none" data-testid="text-profile-name">{me.name}</div>
              <div className="mono text-[12px] text-[#52524e] mt-3" data-testid="text-profile-email">{me.email}</div>
              <div className="mt-5"><RoleTag role={me.role} /></div>
            </div>
            <dl className="border-t border-[#d8d6d0] mono text-[12px]">
              {[
                ['INSTITUTION', institution.name],
                ['DOMAIN', institution.domain],
                ['JOINED', fmtDate(me.joinedAt)],
                ['ENTRY', me.joinedViaCode ? 'VERIFIED INVITE CODE' : 'FOUNDING MEMBER'],
              ].map(([k, v]) => (
                <div key={k} className="flex justify-between gap-4 px-6 py-3 border-b last:border-b-0 border-[#d8d6d0]"><dt className="text-[#52524e] tracking-[0.08em]">{k}</dt><dd className="font-semibold text-right">{v}</dd></div>
              ))}
            </dl>
          </div>
          <SkillsEditor />
        </section>
        <section className="lg:col-span-5 px-5 md:px-10 lg:px-8 py-8">
          <div className="eyebrow">Operating mode</div>
          {elevated ? (
            <div className="mt-4 border border-[#0047ff] bg-white" data-testid="panel-elevated">
              <div className="bg-[#0047ff] text-white mono text-[11px] tracking-[0.1em] px-4 py-2 flex items-center gap-2"><Lock size={12} /> INSTITUTION-ASSIGNED ROLE</div>
              <div className="p-5">
                <p className="text-[18px] font-bold tracking-tight">You hold {me.role} privileges.</p>
                <p className="text-[14.5px] text-[#3a3a37] mt-2">Faculty and admin roles are granted by the institution and cannot be changed from here. {me.role === 'admin' ? 'As an admin you also cannot change your own role.' : 'Another admin can adjust it from the members directory.'}</p>
              </div>
            </div>
          ) : (
            <>
              <p className="text-[15px] text-[#3a3a37] mt-3 max-w-[44ch]">Switch to organiser when you run events or clubs on campus. This toggle never grants faculty or admin access.</p>
              <div className="grid grid-cols-2 border border-[#111] mt-5">
                {(['member', 'organiser'] as const).map((m) => {
                  const active = me.role === m;
                  return (
                    <button key={m} onClick={() => setMode(m)} disabled={mode.isPending}
                      className={`text-left p-5 snap disabled:opacity-60 ${m === 'organiser' ? 'border-l border-[#111]' : ''} ${active ? (m === 'organiser' ? 'bg-[#ff3b00] text-white' : 'bg-[#111] text-white') : 'bg-white hover:bg-[#f6f5f0]'}`}
                      data-testid={`toggle-mode-${m}`} aria-pressed={active}>
                      <span className="mono text-[10.5px] tracking-[0.1em] block opacity-80">{active ? 'CURRENT' : mode.isPending ? 'SWITCHING' : 'SELECT'}</span>
                      <span className="block text-[22px] font-bold tracking-[-0.03em] mt-6 capitalize">{m}</span>
                    </button>
                  );
                })}
              </div>
            </>
          )}
        </section>
      </div>
    </>
  );
}
