import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useApplyToTeam, useWithdrawTeamApplication } from '@workspace/api-client-react';
import type { RecruitmentTeam } from '@workspace/api-client-react';
import { useToast } from '@/hooks/use-toast';
import { errMessage } from '@/lib/beacon';
import { fmtTimestampIST } from '@/lib/events';
import { invalidateTeams } from '@/lib/teams';
import { AppStatusTag, FormError } from '@/components/teams/team-bits';

export function ApplyPanel({ team, meId }: { team: RecruitmentTeam; meId: number }) {
  const qc = useQueryClient();
  const { toast } = useToast();
  const apply = useApplyToTeam();
  const withdraw = useWithdrawTeamApplication();
  const [positionId, setPositionId] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState<string | null>(null);
  const mine = team.applications.filter((a) => a.applicantId === meId);
  const active = mine.find((a) => a.status === 'pending' || a.status === 'accepted');
  const openRoles = team.positions.filter((p) => p.spotsFilled < p.spotsTotal);

  const submit = () => {
    setError(null);
    const pid = Number(positionId);
    if (!pid) return setError('Choose a role to apply for.');
    if (message.trim().length > 1000) return setError('Message must be 1000 characters or fewer.');
    apply.mutate({ id: team.id, data: { positionId: pid, message: message.trim() } }, {
      onSuccess: () => { invalidateTeams(qc, team.id, team.eventId); setMessage(''); setPositionId(''); toast({ title: 'Request sent', description: 'The team leader will review it.' }); },
      onError: (e) => setError(errMessage(e, 'Could not send the request. Your message is kept.')),
    });
  };
  const doWithdraw = (requestId: number, accepted: boolean) => {
    if (!window.confirm(accepted ? 'Leave this team?' : 'Withdraw this join request?')) return;
    withdraw.mutate({ id: team.id, requestId }, {
      onSuccess: () => { invalidateTeams(qc, team.id, team.eventId); toast({ title: accepted ? 'You left the team' : 'Request withdrawn' }); },
      onError: (e) => toast({ title: 'Action failed', description: errMessage(e), variant: 'destructive' }),
    });
  };

  return (
    <section id="join-team" tabIndex={-1} className="border border-[#111] bg-white scroll-mt-4" data-testid="panel-apply">
      <div className="bg-[#111] text-[#f6f5f0] mono text-[11px] tracking-[0.1em] px-4 py-2">JOIN THIS TEAM</div>
      <div className="p-5 space-y-4">
        {mine.length > 0 && (
          <div className="border-b border-[#d8d6d0] pb-4 space-y-3">
            {mine.map((a) => (
              <div key={a.id} className="flex flex-wrap items-center justify-between gap-2" data-testid={`row-own-application-${a.id}`}>
                <div><div className="font-semibold text-[14px]">{a.roleTitle}</div><div className="mono text-[11px] text-[#52524e]">{fmtTimestampIST(a.createdAt)}</div></div>
                <div className="flex items-center gap-2">
                  <AppStatusTag status={a.status} />
                  {a.status !== 'declined' && (
                    <button className="btn btn-danger btn-sm" disabled={withdraw.isPending} onClick={() => doWithdraw(a.id, a.status === 'accepted')} data-testid={`button-withdraw-${a.id}`}>
                      {a.status === 'accepted' ? 'Leave' : 'Withdraw'}
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
        {active ? null : team.positions.length === 0 ? (
          <p className="text-[14px] text-[#52524e]" data-testid="text-no-open-roles">
            The leader has not listed any open roles yet. Ask the leader to open this team and choose <strong>Add role</strong>. Once a role is available, you can request to join here.
          </p>
        ) : openRoles.length === 0 ? (
          <p className="text-[14px] text-[#52524e]" data-testid="text-roles-full">All roles are filled. The leader must add another available spot before you can request to join.</p>
        ) : !team.recruitmentOpen ? (
          <p className="text-[14px] text-[#52524e]" data-testid="text-recruitment-closed">Recruitment is closed for this team.</p>
        ) : (
          <>
            <div><label htmlFor="ap-role" className="eyebrow block mb-2">Role</label>
              <select id="ap-role" className="field" value={positionId} onChange={(e) => setPositionId(e.target.value)} data-testid="select-apply-role">
                <option value="">Select a role</option>
                {openRoles.map((p) => <option key={p.id} value={p.id}>{p.roleTitle} ({p.spotsTotal - p.spotsFilled} open)</option>)}
              </select></div>
            <div><label htmlFor="ap-msg" className="eyebrow block mb-2">Message to leader</label>
              <textarea id="ap-msg" className="field" rows={3} maxLength={1000} value={message} onChange={(e) => setMessage(e.target.value)} placeholder="Relevant skills, availability" data-testid="input-apply-message" /></div>
            <FormError msg={error} />
            <button className="btn btn-signal w-full" disabled={apply.isPending} onClick={submit} data-testid="button-apply">{apply.isPending ? 'Sending…' : 'Request to join'}</button>
            {team.eventId && <p className="text-[12px] text-[#52524e]">Joining does not register you for the event. Only the leader registers.</p>}
          </>
        )}
      </div>
    </section>
  );
}
