import { useMemo, useState } from 'react';
import { Plus, Users } from 'lucide-react';
import { useListTeams, getListTeamsQueryKey } from '@workspace/api-client-react';
import type { CampusEvent, Member } from '@workspace/api-client-react';
import { ErrorPanel, SkeletonRows } from '@/components/brand';
import { TeamRow } from '@/components/teams/team-bits';
import { CreateTeamForm } from '@/components/teams/create-team-form';
import { MyApplications } from '@/components/teams/my-applications';
import { errMessage, pad } from '@/lib/beacon';

/** Teams for one campus team event: listing, recruitment, creation and join entry points. */
export function EventTeams({ e, me }: { e: CampusEvent; me: Member }) {
  const [creating, setCreating] = useState(false);
  const q = useListTeams({ query: { queryKey: getListTeamsQueryKey(), refetchInterval: 15000 } });
  const teams = useMemo(() => (q.data ?? []).filter((t) => t.eventId === e.id && !t.externalEvent), [q.data, e.id]);
  const mine = teams.filter((t) => t.leaderId === me.id || t.roster.some((r) => r.memberId === me.id));
  const others = teams.filter((t) => !mine.includes(t));
  const recruiting = others.filter((t) => t.recruitmentOpen).length;
  const canCreate = e.status === 'approved' && new Date(e.registrationDeadline).getTime() > Date.now();

  return (
    <section id="event-teams" tabIndex={-1} className="mx-5 md:mx-10 mb-10 border border-[#111] bg-white scroll-mt-20 outline-none" data-testid="section-event-teams">
      <div className="bg-[#111] text-[#f6f5f0] px-5 h-10 flex items-center justify-between mono text-[11px] tracking-[0.1em]">
        <span className="flex items-center gap-2"><Users size={13} /> TEAMS FOR THIS EVENT</span>
        <span><span className="text-[#ff3b00]">{pad(teams.length)}</span> LISTED / {pad(recruiting)} RECRUITING</span>
      </div>
      <div className="px-5 py-4 border-b border-[#d8d6d0] flex flex-col md:flex-row md:items-center justify-between gap-3">
        <p className="text-[14px] text-[#3a3a37] max-w-[62ch]">Find a team with an open role and request to join, or start your own and recruit. Joining never registers you; only each team's leader registers the team above.</p>
        {canCreate && <button className="btn btn-signal btn-sm shrink-0" onClick={() => setCreating((v) => !v)} aria-expanded={creating} data-testid="button-toggle-event-team"><Plus size={13} /> {creating ? 'Close' : 'Start a team'}</button>}
      </div>
      {creating && <CreateTeamForm kind="internal" presetEventId={e.id} onClose={() => setCreating(false)} />}
      {q.isLoading ? <SkeletonRows rows={2} /> : q.error ? <div className="p-5"><ErrorPanel message={errMessage(q.error, 'Teams could not be loaded.')} onRetry={() => q.refetch()} /></div>
        : teams.length === 0 ? (
          <div className="px-5 py-8 grid-guides" data-testid="text-no-event-teams">
            <div className="relative z-10">
              <div className="mono text-[11px] text-[#ff3b00] tracking-[0.1em]">TEAMS / 00</div>
              <p className="text-[22px] font-extrabold tracking-[-0.03em] mt-2">No teams yet.</p>
              <p className="text-[14px] text-[#52524e] mt-1">{canCreate ? 'Be the first: start a team, list the roles you need, and accept teammates.' : e.status === 'approved' ? 'The registration deadline has passed.' : 'Teams open once faculty approve this event.'}</p>
            </div>
          </div>
        ) : (
          <>
            {mine.length > 0 && <><div className="px-5 py-2 border-b border-[#d8d6d0] eyebrow">Your teams</div>{mine.map((t) => <TeamRow key={t.id} t={t} meId={me.id} />)}</>}
            {others.length > 0 && <><div className="px-5 py-2 border-b border-[#d8d6d0] eyebrow">Other teams</div>{others.map((t) => <TeamRow key={t.id} t={t} meId={me.id} />)}</>}
          </>
        )}
      <MyApplications teamIds={teams.map((t) => t.id)} />
    </section>
  );
}
