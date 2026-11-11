import { travelAllowed } from '@/lib/travel';
import { useState } from 'react';
import { Link } from 'wouter';
import { ArrowLeft, UserMinus } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { useGetRecruitmentTeam, getGetRecruitmentTeamQueryKey, useWithdrawTeamApplication } from '@workspace/api-client-react';
import type { Member } from '@workspace/api-client-react';
import { useToast } from '@/hooks/use-toast';
import { ErrorPanel, SkeletonRows } from '@/components/brand';
import { EmptyBlock } from '@/components/events';
import { ExternalBadge, RecruitTag, SafeLink } from '@/components/teams/team-bits';
import { PositionsManager } from '@/components/teams/positions-manager';
import { LeaderRequests } from '@/components/teams/leader-requests';
import { ApplyPanel } from '@/components/teams/apply-panel';
import { TeamSettings } from '@/components/teams/team-settings';
import { TeamSizeNotice } from '@/components/teams/team-size-notice';
import { errMessage, errStatus, pad } from '@/lib/beacon';
import { fmtEventDate, useTitle } from '@/lib/events';
import { invalidateTeams } from '@/lib/teams';

export default function TeamDetail({ me, id }: { me: Member; id: number }) {
  const qc = useQueryClient();
  const { toast } = useToast();
  const [editing, setEditing] = useState(false);
  const valid = Number.isInteger(id) && id > 0;
  const q = useGetRecruitmentTeam(id, { query: { queryKey: getGetRecruitmentTeamQueryKey(id), enabled: valid, refetchInterval: 10000 } });
  const removeMember = useWithdrawTeamApplication();
  const t = q.data;
  useTitle(t?.name ?? 'Team');

  if (!valid || errStatus(q.error) === 404) return (
    <div className="p-5 md:p-10"><EmptyBlock code="TEAM / 404" title="Team not found." body="It may have been deleted by its leader.">
      <Link href="/workspace/teams" className="btn btn-line btn-sm" data-testid="link-back-teams">Back to teams</Link></EmptyBlock></div>
  );
  if (q.isLoading) return <div className="p-5 md:p-10"><SkeletonRows rows={6} /></div>;
  if (q.error || !t) return <div className="p-5 md:p-10"><ErrorPanel message={errMessage(q.error)} onRetry={() => q.refetch()} /></div>;

  const isLeader = t.leaderId === me.id;
  const ext = t.externalEvent;
  const ownApplication = t.applications.find((a) => a.applicantId === me.id && a.status !== 'declined');
  const goToJoin = () => {
    const panel = document.getElementById('join-team');
    panel?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    panel?.focus({ preventScroll: true });
  };
  const kick = (requestId: number, name: string) => {
    if (!window.confirm(`Remove ${name} from the team?`)) return;
    removeMember.mutate({ id: t.id, requestId }, {
      onSuccess: () => { invalidateTeams(qc, t.id, t.eventId); toast({ title: 'Member removed', description: `${name} is off the roster.` }); },
      onError: (e) => toast({ title: 'Could not remove member', description: errMessage(e), variant: 'destructive' }),
    });
  };

  return (
    <>
      <div className="border-b border-[#d8d6d0] grid-guides">
        <div className="relative z-10 px-5 md:px-10 pt-8 pb-8">
          <Link href={ext ? '/workspace/external-events' : t.eventId ? `/workspace/events/${t.eventId}#event-teams` : '/workspace/teams'} className="inline-flex items-center gap-2 mono text-[11px] tracking-[0.08em] hover:text-[#ff3b00] snap" data-testid="link-back">
            <ArrowLeft size={13} /> {ext ? 'EXTERNAL BOARD' : t.eventId ? 'EVENT TEAMS' : 'MY TEAMS'}
          </Link>
          {ext && <div className="mt-5"><ExternalBadge large /></div>}
          <div className="flex flex-wrap items-center gap-2 mt-5"><RecruitTag open={t.recruitmentOpen} />{isLeader && <span className="mono text-[10px] tracking-[0.08em] px-2 py-1 border border-[#111]">YOU LEAD</span>}</div>
          <h1 className="text-[40px] md:text-[64px] font-extrabold tracking-[-0.05em] leading-[0.92] mt-4 break-words" data-testid="text-team-name">{t.name}</h1>
          {t.description && <p className="text-[16px] text-[#3a3a37] mt-4 max-w-[60ch] whitespace-pre-line">{t.description}</p>}
          <div className="mt-6 grid grid-cols-2 md:grid-cols-4 border-t border-l border-[#d8d6d0] bg-white">
            <div className="p-4 border-r border-b border-[#d8d6d0]"><div className="eyebrow">Event</div>
              {ext ? <div className="font-semibold mt-1">{ext.eventName}</div>
                : t.eventTitle ? <Link href={`/workspace/events/${t.eventId}`} className="font-semibold mt-1 block underline underline-offset-4 hover:text-[#ff3b00]" data-testid="link-team-event">{t.eventTitle}</Link>
                : <span className="font-semibold mt-1 block text-[#52524e]">Internal event unavailable</span>}
            </div>
            <div className="p-4 border-r border-b border-[#d8d6d0]"><div className="eyebrow">{ext ? 'Date' : 'Team size'}</div>
              <div className="mono text-[13px] mt-1" data-testid="text-team-size-range">{ext ? fmtEventDate(ext.eventDate) : t.maxTeamSize ? `${t.minTeamSize}–${t.maxTeamSize} INCL. LEADER` : 'UNAVAILABLE'}</div></div>
            <div className="p-4 border-r border-b border-[#d8d6d0]"><div className="eyebrow">Leader</div><div className="font-semibold mt-1">{t.leaderName}</div></div>
            <div className="p-4 border-r border-b border-[#d8d6d0]"><div className="eyebrow">{ext ? 'Official link' : 'Registration'}</div>
              <div className="mt-1">{ext ? <SafeLink url={ext.externalLink} /> : <span className="text-[13px]">Leader registers on the event page</span>}</div></div>
          </div>
          {isLeader && !editing && <button className="btn btn-ink btn-sm mt-6" onClick={() => setEditing(true)} data-testid="button-edit-team">Edit team</button>}
          {!isLeader && <button className="btn btn-signal btn-sm mt-6" onClick={goToJoin} data-testid="button-open-join-team">
            {ownApplication?.status === 'accepted' ? 'Your team membership' : ownApplication ? 'View your join request' : 'Join team'}
          </button>}
        </div>
      </div>
      {isLeader && editing && <TeamSettings key={t.id} team={t} onDone={() => setEditing(false)} />}
      <div className="grid grid-cols-1 lg:grid-cols-12">
        <div className="lg:col-span-8 lg:border-r border-[#d8d6d0] min-w-0">
          <PositionsManager team={t} isLeader={isLeader} />
          <section className="border-b border-[#d8d6d0]" data-testid="section-roster">
            <div className="px-5 md:px-10 py-4 border-b border-[#d8d6d0] flex items-center gap-3"><span className="mono text-[11px] text-[#ff3b00]">02</span><span className="eyebrow">Roster</span><span className="mono text-[11px] ml-auto">{pad(t.roster.length)}</span></div>
            {t.roster.map((r) => (
              <div key={`${r.memberId}-${r.requestId ?? 'lead'}`} className="grid grid-cols-12 gap-3 px-5 md:px-10 py-4 border-b border-[#d8d6d0] bg-white items-center" data-testid={`row-roster-${r.memberId}`}>
                <span className="col-span-7 md:col-span-6 font-semibold">{r.name}{r.memberId === me.id && <span className="mono text-[10px] text-[#52524e] ml-2">YOU</span>}</span>
                <span className="col-span-5 md:col-span-4 mono text-[12px]">{r.requestId === null ? 'LEADER' : r.roleTitle}</span>
                <span className="col-span-12 md:col-span-2 md:text-right">
                  {isLeader && r.requestId !== null && (
                    <button className="btn btn-danger btn-sm" disabled={removeMember.isPending} onClick={() => kick(r.requestId!, r.name)} data-testid={`button-remove-member-${r.memberId}`}><UserMinus size={13} /> Remove</button>
                  )}
                </span>
              </div>
            ))}
          </section>
          {isLeader && <LeaderRequests team={t} />}
        </div>
        <aside className="order-first lg:order-last lg:col-span-4 p-5 md:p-8">
          {isLeader ? (
            <div className="border border-[#d8d6d0] bg-white p-5" data-testid="panel-leader-note">
              <div className="eyebrow">Leader desk</div>
              <p className="text-[14px] mt-2">You lead this team, so you do not need to join it.</p>
              <div className="mt-3"><TeamSizeNotice memberCount={t.roster.length} minimum={t.minTeamSize} maximum={t.maxTeamSize} isRegistered={t.isRegistered} /></div>
              <p className="text-[14px] mt-2">{t.positions.length === 0
                ? 'No one can request to join until you publish an open role. Use Add role in Role openings to set the skills and available spots.'
                : t.positions.every((p) => p.spotsFilled >= p.spotsTotal)
                  ? 'All advertised roles are filled. Add a role or increase its available spots within the team-size limit to recruit more members.'
                  : t.recruitmentOpen ? 'Recruitment is open. Other members can use Join team to apply for an open role.'
                    : 'Recruitment is closed by event approval, deadline or the team-size limit. Existing members remain.'}</p>
              {t.eventId && <Link href={`/workspace/events/${t.eventId}`} className="btn btn-line btn-sm mt-4" data-testid="link-register-event">Event registration</Link>}
              {isLeader && travelAllowed(me) && <Link href="/workspace/travel" className="btn btn-line btn-sm mt-4 ml-2" data-testid="link-team-travel">Coordinate travel</Link>}
            </div>
          ) : <ApplyPanel team={t} meId={me.id} />}
        </aside>
      </div>
    </>
  );
}
