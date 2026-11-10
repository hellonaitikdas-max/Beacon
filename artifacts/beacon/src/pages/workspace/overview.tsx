import { Link } from 'wouter';
import { ArrowRight } from 'lucide-react';
import { useGetWorkspace, getGetWorkspaceQueryKey } from '@workspace/api-client-react';
import type { Member } from '@workspace/api-client-react';
import { PageHead } from '@/components/workspace-shell';
import { ErrorPanel, RoleTag } from '@/components/brand';
import { canManage, errMessage, fmtDate, pad, ROLE_LABEL } from '@/lib/beacon';

export default function Overview({ me }: { me: Member }) {
  const { data, isLoading, error, refetch, dataUpdatedAt } = useGetWorkspace({
    query: { queryKey: getGetWorkspaceQueryKey(), refetchInterval: 15000 },
  });
  const manage = canManage(me.role);

  return (
    <>
      <PageHead index="01" eyebrow="Institution overview" title={data ? data.institution.name : isLoading ? <span className="inline-block h-[0.8em] w-[8ch] skeleton-bar align-middle" /> : 'Overview'}>
        {data && <span className="mono text-[11px] text-[#52524e] tracking-[0.08em]">SYNCED {new Date(dataUpdatedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}</span>}
      </PageHead>
      <div className="px-5 md:px-10 py-8 md:py-10 space-y-10">
        {error && <ErrorPanel message={errMessage(error, 'Could not load the workspace.')} onRetry={() => refetch()} />}
        {isLoading && (
          <div className="grid grid-cols-2 md:grid-cols-4 gap-px bg-[#d8d6d0] border border-[#d8d6d0]">
            {Array.from({ length: 4 }).map((_, i) => <div key={i} className="bg-[#f6f5f0] h-36 p-5"><div className="h-3 w-20 skeleton-bar" /><div className="h-10 w-16 skeleton-bar mt-6" /></div>)}
          </div>
        )}
        {data && (
          <>
            <div className="grid grid-cols-4 md:grid-cols-12 border-t border-[#111]">
              <div className="col-span-4 md:col-span-7 py-6 md:pr-8">
                <div className="eyebrow">About</div>
                <p className="text-[18px] leading-[1.5] mt-3 max-w-[60ch]" data-testid="text-institution-description">
                  {data.institution.description || <span className="text-[#9a9890]">No description has been written for this institution yet.</span>}
                </p>
              </div>
              <dl className="col-span-4 md:col-span-5 md:border-l border-[#d8d6d0] md:pl-8 py-6 mono text-[12px]">
                {[
                  ['DOMAIN', data.institution.domain],
                  ['ESTABLISHED', fmtDate(data.institution.createdAt)],
                  ['TENANT ID', `#${pad(data.institution.id, 4)}`],
                ].map(([k, v]) => (
                  <div key={k} className="flex justify-between py-2.5 border-b border-[#d8d6d0]"><dt className="text-[#52524e] tracking-[0.08em]">{k}</dt><dd className="font-semibold">{v}</dd></div>
                ))}
              </dl>
            </div>

            <div className="grid grid-cols-2 md:grid-cols-4 gap-px bg-[#d8d6d0] border border-[#d8d6d0]">
              {[
                { k: 'Members', v: data.memberCount, c: '#111' },
                { k: 'Organisers', v: data.organiserCount, c: '#ff3b00' },
                { k: 'Faculty + admin', v: data.facultyCount, c: '#0047ff' },
                ...(data.activeInviteCount !== null ? [{ k: 'Active codes', v: data.activeInviteCount, c: '#008a4b' }] : []),
              ].map((s) => (
                <div key={s.k} className="bg-[#f6f5f0] p-5 md:p-6 cell-invert" data-testid={`stat-${s.k.toLowerCase().replace(/\W+/g, '-')}`}>
                  <div className="flex items-center gap-2"><span className="w-2.5 h-2.5" style={{ background: s.c }} /><span className="eyebrow">{s.k}</span></div>
                  <div className="mono text-[48px] md:text-[64px] font-bold tracking-[-0.05em] leading-none mt-6">{pad(s.v)}</div>
                </div>
              ))}
            </div>

            <div className="grid grid-cols-4 md:grid-cols-12 gap-px bg-[#d8d6d0] border border-[#d8d6d0]">
              <div className="col-span-4 md:col-span-6 bg-white p-6">
                <div className="eyebrow">Your position</div>
                <div className="flex items-center gap-3 mt-4">
                  <span className="text-[26px] font-bold tracking-[-0.03em]">{data.member.name}</span>
                  <RoleTag role={data.member.role} />
                </div>
                <p className="text-[14.5px] text-[#3a3a37] mt-3">
                  Joined {fmtDate(data.member.joinedAt)} {data.member.joinedViaCode ? 'with a verified invite code' : 'as founding member'}. You hold the {ROLE_LABEL[data.member.role].toLowerCase()} role.
                </p>
                <Link href="/workspace/profile" className="btn btn-line btn-sm mt-5" data-testid="link-profile">Manage membership <ArrowRight size={14} /></Link>
              </div>
              {manage ? (
                <div className="col-span-4 md:col-span-6 bg-[#111] text-[#f6f5f0] p-6 flex flex-col">
                  <div className="mono text-[11px] tracking-[0.1em] text-[#ff3b00]">ADMIN DESK</div>
                  <p className="text-[22px] font-bold tracking-[-0.03em] mt-4 leading-tight">Grow the campus by issuing codes. Shape it by assigning roles.</p>
                  <div className="grid grid-cols-2 gap-px bg-[#333] mt-auto pt-px">
                    <Link href="/workspace/invites" className="bg-[#111] h-12 px-4 flex items-center justify-between mono text-[11px] tracking-[0.08em] hover:bg-[#ff3b00] snap" data-testid="link-quick-invites">INVITES <ArrowRight size={14} /></Link>
                    <Link href="/workspace/members" className="bg-[#111] h-12 px-4 flex items-center justify-between mono text-[11px] tracking-[0.08em] hover:bg-[#ff3b00] snap" data-testid="link-quick-members">MEMBERS <ArrowRight size={14} /></Link>
                  </div>
                </div>
              ) : (
                <div className="col-span-4 md:col-span-6 bg-[#f6f5f0] p-6">
                  <div className="eyebrow">Verified space</div>
                  <p className="text-[20px] font-bold tracking-[-0.02em] mt-4 leading-tight">Everyone here entered with a code issued by {data.institution.name}.</p>
                  <p className="text-[14.5px] text-[#3a3a37] mt-3">Switch on organiser mode from your membership page when you start running things on campus.</p>
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </>
  );
}
