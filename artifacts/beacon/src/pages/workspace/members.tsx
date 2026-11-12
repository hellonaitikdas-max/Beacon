import { useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Search } from 'lucide-react';
import {
  useListMembers,
  useUpdateMemberRole,
  getListMembersQueryKey,
  getGetWorkspaceQueryKey,
  getGetMeQueryKey,
} from '@workspace/api-client-react';
import type { Member, Role } from '@workspace/api-client-react';
import { useToast } from '@/hooks/use-toast';
import { PageHead } from '@/components/workspace-shell';
import { ErrorPanel, RoleTag, SkeletonRows } from '@/components/brand';
import { errMessage, fmtDate, ROLE_LABEL } from '@/lib/beacon';

const ROLES: Role[] = ['member', 'organiser', 'faculty', 'admin'];

export default function Members({ me }: { me: Member }) {
  const qc = useQueryClient();
  const { toast } = useToast();
  const { data, isLoading, error, refetch } = useListMembers({ query: { queryKey: getListMembersQueryKey(), refetchInterval: 15000 } });
  const update = useUpdateMemberRole();
  const [q, setQ] = useState('');
  const [roleFilter, setRoleFilter] = useState<Role | 'all'>('all');
  const [pendingId, setPendingId] = useState<number | null>(null);

  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    return (data ?? []).filter((m) =>
      (roleFilter === 'all' || m.role === roleFilter) &&
      (!s || m.name.toLowerCase().includes(s) || m.email.toLowerCase().includes(s)));
  }, [data, q, roleFilter]);

  const counts = useMemo(() => {
    const c: Record<string, number> = { all: data?.length ?? 0 };
    for (const m of data ?? []) c[m.role] = (c[m.role] ?? 0) + 1;
    return c;
  }, [data]);

  const change = (m: Member, role: Role) => {
    if (role === m.role) return;
    setPendingId(m.id);
    update.mutate({ id: m.id, data: { role } }, {
      onSuccess: (updated) => {
        qc.invalidateQueries({ queryKey: getListMembersQueryKey() });
        qc.invalidateQueries({ queryKey: getGetWorkspaceQueryKey() });
        qc.invalidateQueries({ queryKey: getGetMeQueryKey() });
        toast({ title: 'Role updated', description: `${updated.name} is now ${ROLE_LABEL[updated.role].toLowerCase()}.` });
      },
      onError: (err) => toast({ title: 'Role change refused', description: errMessage(err), variant: 'destructive' }),
      onSettled: () => setPendingId(null),
    });
  };

  return (
    <>
      <PageHead index="06" eyebrow="Membership directory" title="Members">
        <label className="relative block w-full md:w-[300px]">
          <Search size={15} aria-hidden="true" className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[#52524e]" />
          <input className="field field-search h-11" aria-label="Search members by name or email" placeholder="Search name or email" value={q} onChange={(e) => setQ(e.target.value)} data-testid="input-search-members" />
        </label>
      </PageHead>
      <div className="px-5 md:px-10 py-8">
        <div className="flex flex-wrap border border-[#111] w-fit mb-6">
          {(['all', ...ROLES] as const).map((r, i) => (
            <button key={r} onClick={() => setRoleFilter(r)}
              className={`h-9 px-3 mono text-[10.5px] tracking-[0.08em] uppercase snap ${i ? 'border-l border-[#111]' : ''} ${roleFilter === r ? 'bg-[#111] text-white' : 'hover:bg-white'}`} data-testid={`filter-role-${r}`}>
              {r} <span className="text-[#ff3b00] ml-1">{counts[r] ?? 0}</span>
            </button>
          ))}
        </div>
        {error && <ErrorPanel message={errMessage(error, 'Could not load members.')} onRetry={() => refetch()} />}
        {isLoading && <SkeletonRows rows={6} />}
        {data && list.length === 0 && (
          <div className="border border-dashed border-[#b9b7af] p-10" data-testid="empty-members">
            <p className="text-[18px] font-bold tracking-tight">{data.length === 0 ? 'Nobody here yet.' : 'No members match this filter.'}</p>
            <p className="text-[14px] text-[#52524e] mt-2">{data.length === 0 ? 'Issue an invite code to bring your first students in.' : 'Clear the search or choose another role.'}</p>
          </div>
        )}
        {data && list.length > 0 && (
          <div className="overflow-x-auto border-t border-[#111]">
            <table className="w-full min-w-[720px] text-left border-collapse">
              <thead>
                <tr className="border-b border-[#d8d6d0] mono text-[10.5px] tracking-[0.1em] text-[#52524e]">
                  <th className="py-3 pr-4 font-medium">NAME</th><th className="py-3 px-3 font-medium">JOINED</th><th className="py-3 px-3 font-medium">ENTRY</th><th className="py-3 px-3 font-medium">CURRENT</th><th className="py-3 pl-3 font-medium">ASSIGN ROLE</th>
                </tr>
              </thead>
              <tbody>
                {list.map((m) => {
                  const self = m.id === me.id;
                  return (
                    <tr key={m.id} className="border-b border-[#d8d6d0] hover:bg-white snap" data-testid={`row-member-${m.id}`}>
                      <td className="py-4 pr-4">
                        <div className="flex items-center gap-3">
                          <span className="w-9 h-9 shrink-0 bg-[#111] text-[#f6f5f0] mono text-[12px] flex items-center justify-center">
                            {m.name.split(/\s+/).map((p) => p[0]).slice(0, 2).join('').toUpperCase()}
                          </span>
                          <div className="min-w-0">
                            <div className="font-semibold text-[15px] truncate">{m.name}{self && <span className="mono text-[10px] ml-2 text-[#ff3b00]">YOU</span>}</div>
                            <div className="mono text-[11px] text-[#52524e] truncate">{m.email}</div>
                          </div>
                        </div>
                      </td>
                      <td className="py-4 px-3 mono text-[11.5px] text-[#52524e]">{fmtDate(m.joinedAt)}</td>
                      <td className="py-4 px-3 mono text-[10.5px] tracking-[0.08em]">{m.joinedViaCode ? 'CODE' : 'FOUNDER'}</td>
                      <td className="py-4 px-3"><RoleTag role={m.role} /></td>
                      <td className="py-4 pl-3">
                        {self ? (
                          <span className="mono text-[10.5px] tracking-[0.08em] text-[#9a9890]">LOCKED / OWN ROLE</span>
                        ) : (
                          <div className="flex border border-[#d8d6d0] w-fit">
                            {ROLES.map((r, i) => (
                              <button key={r} disabled={pendingId === m.id} onClick={() => change(m, r)}
                                className={`h-8 px-2.5 mono text-[10px] tracking-[0.06em] uppercase snap disabled:opacity-50 ${i ? 'border-l border-[#d8d6d0]' : ''} ${m.role === r ? 'bg-[#111] text-white' : 'bg-white hover:bg-[#ff3b00] hover:text-white'}`}
                                data-testid={`button-role-${m.id}-${r}`}>{r}</button>
                            ))}
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <p className="mono text-[10.5px] tracking-[0.06em] text-[#52524e] mt-6">ROLE CHANGES ARE VALIDATED BY THE SERVER. REFUSED CHANGES ARE REPORTED, NOT APPLIED.</p>
      </div>
    </>
  );
}
