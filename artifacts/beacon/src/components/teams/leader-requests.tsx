import { useQueryClient } from '@tanstack/react-query';
import { useReviewTeamApplication, useWithdrawTeamApplication } from '@workspace/api-client-react';
import type { RecruitmentTeam } from '@workspace/api-client-react';
import { useToast } from '@/hooks/use-toast';
import { errMessage } from '@/lib/beacon';
import { fmtTimestampIST } from '@/lib/events';
import { invalidateTeams } from '@/lib/teams';
import { AppStatusTag } from '@/components/teams/team-bits';

export function LeaderRequests({ team }: { team: RecruitmentTeam }) {
  const qc = useQueryClient();
  const { toast } = useToast();
  const review = useReviewTeamApplication();
  const remove = useWithdrawTeamApplication();
  const apps = [...team.applications].sort((a, b) => (a.status === 'pending' ? -1 : 0) - (b.status === 'pending' ? -1 : 0));
  const busy = review.isPending || remove.isPending;
  const fail = (e: unknown) => toast({ title: 'Action failed', description: errMessage(e), variant: 'destructive' });

  const decide = (requestId: number, decision: 'accepted' | 'declined') =>
    review.mutate({ id: team.id, requestId, data: { decision } }, {
      onSuccess: () => { invalidateTeams(qc, team.id, team.eventId); toast({ title: decision === 'accepted' ? 'Request accepted' : 'Request declined' }); },
      onError: fail,
    });

  return (
    <section className="border-b border-[#d8d6d0]" data-testid="section-incoming-requests">
      <div className="px-5 md:px-10 py-4 border-b border-[#d8d6d0] flex items-center gap-3"><span className="mono text-[11px] text-[#ff3b00]">03</span><span className="eyebrow">Incoming requests (leader only)</span></div>
      {apps.length === 0 ? <p className="px-5 md:px-10 py-6 text-[14px] text-[#52524e]">No join requests yet.</p> : apps.map((a) => (
        <div key={a.id} className="grid grid-cols-12 gap-3 px-5 md:px-10 py-4 border-b border-[#d8d6d0] bg-white items-start" data-testid={`row-request-${a.id}`}>
          <div className="col-span-12 md:col-span-4"><div className="font-semibold">{a.applicantName}</div><div className="mono text-[11px] text-[#52524e]">{a.roleTitle} / {fmtTimestampIST(a.createdAt)}</div></div>
          <p className="col-span-12 md:col-span-4 text-[14px] text-[#3a3a37] break-words">{a.message || <span className="text-[#9a9890]">No message</span>}</p>
          <div className="col-span-12 md:col-span-4 flex flex-wrap items-center gap-2 md:justify-end">
            <AppStatusTag status={a.status} />
            {a.status === 'pending' && <>
              <button className="btn btn-signal btn-sm" disabled={busy} onClick={() => decide(a.id, 'accepted')} data-testid={`button-accept-${a.id}`}>Accept</button>
              <button className="btn btn-line btn-sm" disabled={busy} onClick={() => decide(a.id, 'declined')} data-testid={`button-decline-${a.id}`}>Decline</button>
            </>}
          </div>
        </div>
      ))}
      {review.isPending && <span className="sr-only">Saving</span>}
      {remove.isPending && <span className="sr-only">Removing</span>}
    </section>
  );
}
