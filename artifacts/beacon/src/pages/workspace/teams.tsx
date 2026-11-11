import { useMemo, useState } from 'react';
import { Link } from 'wouter';
import { ArrowRight, Plus } from 'lucide-react';
import { useListTeams, getListTeamsQueryKey } from '@workspace/api-client-react';
import type { Member, RecruitmentTeam } from '@workspace/api-client-react';
import { PageHead } from '@/components/workspace-shell';
import { ErrorPanel, SkeletonRows } from '@/components/brand';
import { EmptyBlock } from '@/components/events';
import { TeamRow } from '@/components/teams/team-bits';
import { CreateTeamForm } from '@/components/teams/create-team-form';
import { MyApplications } from '@/components/teams/my-applications';
import { errMessage, pad } from '@/lib/beacon';
import { useTitle } from '@/lib/events';

export function TeamList({ teams, meId, index, label, empty }: { teams: RecruitmentTeam[]; meId: number; index: string; label: string; empty: string }) {
  return (
    <section className="border-b border-[#d8d6d0]">
      <div className="px-5 md:px-10 py-4 border-b border-[#d8d6d0] flex items-center gap-3"><span className="mono text-[11px] text-[#ff3b00]">{index}</span><span className="eyebrow">{label}</span><span className="mono text-[11px] ml-auto">{pad(teams.length)}</span></div>
      {teams.length ? teams.map((t) => <TeamRow key={t.id} t={t} meId={meId} />) : <p className="px-5 md:px-10 py-6 text-[14px] text-[#52524e]">{empty}</p>}
    </section>
  );
}

export default function Teams({ me }: { me: Member }) {
  useTitle('My teams');
  const [creating, setCreating] = useState(false);
  const q = useListTeams({ query: { queryKey: getListTeamsQueryKey(), refetchInterval: 15000 } });
  const internal = useMemo(() => (q.data ?? []).filter((t) => !t.externalEvent), [q.data]);
  const mine = internal.filter((t) => t.leaderId === me.id || t.roster.some((r) => r.memberId === me.id));
  const others = internal.filter((t) => !mine.includes(t));

  return (
    <>
      <PageHead index="05" eyebrow="Teams live inside each team event" title="My teams">
        <div className="flex flex-wrap gap-3">
          <Link href="/workspace/discover" className="btn btn-line btn-sm" data-testid="link-discover-events">Browse team events <ArrowRight size={14} /></Link>
          <button className="btn btn-signal btn-sm" onClick={() => setCreating((v) => !v)} data-testid="button-toggle-create-team"><Plus size={14} /> New team</button>
        </div>
      </PageHead>
      <p className="px-5 md:px-10 py-3 border-b border-[#d8d6d0] bg-white text-[13.5px] text-[#52524e]">Open a team event to see all of its teams, recruit, and register. This page gathers the campus teams you lead or belong to.</p>
      {creating && <CreateTeamForm kind="internal" onClose={() => setCreating(false)} />}
      {q.isLoading ? <SkeletonRows rows={4} /> : q.error ? <div className="p-5 md:p-10"><ErrorPanel message={errMessage(q.error)} onRetry={() => q.refetch()} /></div>
        : internal.length === 0 ? (
          <div className="p-5 md:p-10"><EmptyBlock code="TEAMS / 00" title="No internal teams yet." body="Start one for an approved team event and list the roles you need.">
            <button className="btn btn-signal btn-sm mt-5" onClick={() => setCreating(true)} data-testid="button-empty-create-team">Create a team</button>
          </EmptyBlock></div>
        ) : (
          <>
            <TeamList teams={mine} meId={me.id} index="A" label="My teams" empty="You lead or belong to no internal teams." />
            <TeamList teams={others} meId={me.id} index="B" label="Recruiting on campus" empty="No other internal teams listed." />
          </>
        )}
      <MyApplications />
    </>
  );
}
