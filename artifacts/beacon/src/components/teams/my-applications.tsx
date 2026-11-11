import { Link } from 'wouter';
import { useListMyTeamApplications, getListMyTeamApplicationsQueryKey } from '@workspace/api-client-react';
import { ErrorPanel, SkeletonRows } from '@/components/brand';
import { AppStatusTag } from '@/components/teams/team-bits';
import { errMessage } from '@/lib/beacon';
import { fmtTimestampIST } from '@/lib/events';

export function MyApplications({ teamIds }: { teamIds?: number[] } = {}) {
  const q = useListMyTeamApplications({ query: { queryKey: getListMyTeamApplicationsQueryKey(), refetchInterval: 15000 } });
  const allowed = teamIds ? new Set(teamIds) : null;
  const applications = (q.data ?? []).filter((a) => !allowed || allowed.has(a.teamId));
  return (
    <section className="border-b border-[#d8d6d0]" data-testid="section-my-applications">
      <div className="px-5 md:px-10 py-4 border-b border-[#d8d6d0] flex items-center gap-3"><span className="mono text-[11px] text-[#ff3b00]">C</span><span className="eyebrow">My join requests</span></div>
      {q.isLoading ? <SkeletonRows rows={2} /> : q.error ? <div className="p-5"><ErrorPanel message={errMessage(q.error)} onRetry={() => q.refetch()} /></div>
        : !applications.length ? <p className="px-5 md:px-10 py-6 text-[14px] text-[#52524e]">{teamIds ? 'No join requests for this event.' : 'You have not requested to join any team.'}</p>
        : applications.map((a) => (
          <Link key={a.id} href={`/workspace/teams/${a.teamId}`} className="cell-invert grid grid-cols-12 gap-3 px-5 md:px-10 py-4 border-b border-[#d8d6d0] bg-white items-center" data-testid={`row-my-application-${a.id}`}>
            <span className="col-span-12 md:col-span-5 font-semibold">{a.teamName}</span>
            <span className="col-span-6 md:col-span-3 text-[14px]">{a.roleTitle}</span>
            <span className="col-span-6 md:col-span-2 mono text-[11px] muted-ink text-[#52524e]">{fmtTimestampIST(a.createdAt)}</span>
            <span className="col-span-12 md:col-span-2 md:text-right"><AppStatusTag status={a.status} /></span>
          </Link>
        ))}
    </section>
  );
}
