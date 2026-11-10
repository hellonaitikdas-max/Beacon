import { useMemo, useState } from 'react';
import { Link } from 'wouter';
import { ArrowLeft, Plus } from 'lucide-react';
import { useListTeams, getListTeamsQueryKey } from '@workspace/api-client-react';
import type { Member } from '@workspace/api-client-react';
import { PageHead } from '@/components/workspace-shell';
import { ErrorPanel, SkeletonRows } from '@/components/brand';
import { EmptyBlock } from '@/components/events';
import { ExternalBadge } from '@/components/teams/team-bits';
import { CreateTeamForm } from '@/components/teams/create-team-form';
import { TeamList } from '@/pages/workspace/teams';
import { errMessage } from '@/lib/beacon';
import { useTitle } from '@/lib/events';

export default function ExternalEvents({ me }: { me: Member }) {
  useTitle('External events');
  const [creating, setCreating] = useState(false);
  const q = useListTeams({ query: { queryKey: getListTeamsQueryKey(), refetchInterval: 15000 } });
  const ext = useMemo(() => (q.data ?? []).filter((t) => !!t.externalEvent)
    .sort((a, b) => a.externalEvent!.eventDate.localeCompare(b.externalEvent!.eventDate)), [q.data]);
  const mine = ext.filter((t) => t.leaderId === me.id || t.roster.some((r) => r.memberId === me.id));
  const others = ext.filter((t) => !mine.includes(t));

  return (
    <>
      <PageHead index="06" eyebrow="Outside hackathons + competitions" title="External board">
        <div className="flex flex-wrap gap-3">
          <Link href="/workspace/teams" className="btn btn-line btn-sm" data-testid="link-internal-teams"><ArrowLeft size={14} /> Internal teams</Link>
          <button className="btn btn-ink btn-sm" onClick={() => setCreating((v) => !v)} data-testid="button-toggle-create-external"><Plus size={14} /> Post listing</button>
        </div>
      </PageHead>
      <div className="bg-[#d9232e] text-white px-5 md:px-10 py-4 flex flex-col md:flex-row md:items-center gap-3 border-b border-[#111]">
        <ExternalBadge large />
        <p className="text-[14px]">Listings here are posted by students, bypass the faculty review queue and are not verified by your institution. Check the official link before committing.</p>
      </div>
      {creating && <CreateTeamForm kind="external" onClose={() => setCreating(false)} />}
      {q.isLoading ? <SkeletonRows rows={4} /> : q.error ? <div className="p-5 md:p-10"><ErrorPanel message={errMessage(q.error)} onRetry={() => q.refetch()} /></div>
        : ext.length === 0 ? (
          <div className="p-5 md:p-10"><EmptyBlock code="EXTERNAL / 00" title="No external listings." body="Going to an outside hackathon? List your team and the roles you still need.">
            <button className="btn btn-ink btn-sm mt-5" onClick={() => setCreating(true)} data-testid="button-empty-create-external">Post a listing</button>
          </EmptyBlock></div>
        ) : (
          <>
            <TeamList teams={mine} meId={me.id} index="A" label="My external teams" empty="You have no external listings." />
            <TeamList teams={others} meId={me.id} index="B" label="Open external listings" empty="No other external listings." />
          </>
        )}
    </>
  );
}
