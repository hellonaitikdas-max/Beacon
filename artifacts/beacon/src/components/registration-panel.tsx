import { useEffect, useRef, useState } from 'react';
import { Link } from 'wouter';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowRight, Check, Lock } from 'lucide-react';
import {
  useGetEventRegistration, getGetEventRegistrationQueryKey, useRegisterForEvent, useCreateEventTeam, useWithdrawVolunteerRegistration,
  getListMyRegistrationsQueryKey, getGetEventParticipantsQueryKey,
} from '@workspace/api-client-react';
import type { CampusEvent } from '@workspace/api-client-react';
import { ErrorPanel } from '@/components/brand';
import { errMessage } from '@/lib/beacon';
import { fmtTimestampIST, invalidateEvents } from '@/lib/events';
import { invalidateTeams, teamSizeIssue } from '@/lib/teams';
import { TeamSizeNotice } from '@/components/teams/team-size-notice';

/** Ticks every second so deadline countdown/closed state updates while the page is open. */
export function useNow(ms = 1000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), ms);
    return () => window.clearInterval(t);
  }, [ms]);
  return now;
}

function countdown(ms: number) {
  const s = Math.floor(ms / 1000);
  const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  const p = (n: number) => String(n).padStart(2, '0');
  return d > 0 ? `${d}D ${p(h)}H ${p(m)}M` : `${p(h)}:${p(m)}:${p(sec)}`;
}

export function RegistrationPanel({ e }: { e: CampusEvent }) {
  const qc = useQueryClient();
  const now = useNow();
  const key = getGetEventRegistrationQueryKey(e.id);
  const { data, isLoading, error, refetch } = useGetEventRegistration(e.id, {
    query: { queryKey: key, refetchInterval: 15000, refetchOnMount: 'always' },
  });
  const register = useRegisterForEvent();
  const createTeam = useCreateEventTeam();
  const withdraw = useWithdrawVolunteerRegistration();
  const [confirmWithdraw, setConfirmWithdraw] = useState(false);
  const [withdrawErr, setWithdrawErr] = useState<string | null>(null);
  const submitting = useRef(false);
  const creating = useRef(false);
  const [teamId, setTeamId] = useState<number | null>(null);
  const [name, setName] = useState('');
  const [desc, setDesc] = useState('');
  const [teamErr, setTeamErr] = useState<string | null>(null);
  const [regErr, setRegErr] = useState<string | null>(null);

  const deadline = new Date(e.registrationDeadline).getTime();
  const left = deadline - now;
  const locallyClosed = !(left > 0);
  const isTeam = e.participationType === 'team';
  const isVolunteer = e.participationType === 'volunteer';

  const teams = data?.teams ?? [];
  const selectedTeam = teams.find((t) => t.id === teamId);
  const teamIssue = selectedTeam ? teamSizeIssue(selectedTeam.memberCount, e.minTeamSize, e.maxTeamSize) : null;
  useEffect(() => {
    if (teamId != null && data && !data.teams.some((t) => t.id === teamId)) setTeamId(null);
  }, [data, teamId]);

  const head = (
    <div className="bg-[#111] text-[#f6f5f0] px-5 h-10 flex items-center justify-between mono text-[11px] tracking-[0.1em]">
      <span>{isVolunteer ? 'VOLUNTEER SIGN-UP' : `REGISTRATION / ${isTeam ? 'TEAM' : 'INDIVIDUAL'}`}</span>
      <span className={locallyClosed ? 'text-[#9a9890]' : 'text-[#ff3b00]'} data-testid="text-deadline-countdown">
        {locallyClosed ? 'DEADLINE PASSED' : `CLOSES IN ${countdown(left)}`}
      </span>
    </div>
  );

  if (isLoading) return <div data-testid="panel-registration">{head}<div className="p-5 space-y-3"><div className="h-4 w-40 skeleton-bar" /><div className="h-12 skeleton-bar" /></div></div>;
  if (error || !data) return <div data-testid="panel-registration">{head}<div className="p-5"><ErrorPanel message={errMessage(error, 'Could not load registration.')} onRetry={() => refetch()} /></div></div>;

  const reg = data.registration;
  const afterChange = () => {
    qc.invalidateQueries({ queryKey: key });
    qc.invalidateQueries({ queryKey: getListMyRegistrationsQueryKey() });
    qc.invalidateQueries({ queryKey: getGetEventParticipantsQueryKey(e.id) });
  };
  const doWithdraw = () => {
    setWithdrawErr(null);
    withdraw.mutate({ id: e.id }, {
      onSuccess: () => {
        qc.setQueryData(key, (old: typeof data) => old ? { ...old, registration: null } : old);
        afterChange(); setConfirmWithdraw(false);
      },
      onError: (err) => { setWithdrawErr(errMessage(err, 'Could not withdraw.')); afterChange(); },
    });
  };
  if (reg) {
    return (
      <div data-testid="panel-registration">
        {head}
        <div className="grid md:grid-cols-[auto_1fr] border-b border-[#d8d6d0]">
          <div className="bg-[#008a4b] text-white px-5 py-5 flex items-center gap-3 mono text-[12px] tracking-[0.1em]"><Check size={16} /> CONFIRMED</div>
          <dl className="mono text-[12px] p-5 grid grid-cols-[130px_1fr] gap-y-2" data-testid="panel-receipt">
            <dt className="text-[#52524e]">RECEIPT</dt><dd className="font-semibold" data-testid="text-receipt-id">#{String(reg.id).padStart(6, '0')}</dd>
            <dt className="text-[#52524e]">REGISTERED</dt><dd className="font-semibold">{fmtTimestampIST(reg.registeredAt)}</dd>
            <dt className="text-[#52524e]">TYPE</dt><dd className="font-semibold" data-testid="text-receipt-type">{isVolunteer ? 'VOLUNTEER' : reg.teamName ? 'TEAM LEADER' : 'INDIVIDUAL'}</dd>
            {reg.teamName && <><dt className="text-[#52524e]">TEAM</dt><dd className="font-semibold font-sans text-[14px] break-words" data-testid="text-receipt-team">{reg.teamName} (you, as leader)</dd></>}
          </dl>
        </div>
        <div className="px-5 py-3 text-[13.5px] text-[#52524e] flex flex-wrap items-center justify-between gap-3">
          <span>{isVolunteer ? 'You are signed up as a volunteer. The organiser will see you on the volunteer list.' : reg.teamName ? 'Only you, the team leader, are enrolled. Teammates are not registered by this receipt.' : 'You are enrolled for this event.'}</span>
          <Link href="/workspace/my-registrations" className="mono text-[11px] tracking-[0.08em] hover:text-[#ff3b00] inline-flex items-center gap-1" data-testid="link-my-registrations">MY REGISTRATIONS <ArrowRight size={12} /></Link>
        </div>
        {isVolunteer && (
          <div className="px-5 pb-4 flex flex-wrap items-center gap-2" data-testid="panel-volunteer-withdraw">
            {confirmWithdraw ? (
              <>
                <span className="mono text-[11px] tracking-[0.08em] text-[#d9232e]">WITHDRAW YOUR VOLUNTEER SIGN-UP?</span>
                <button className="btn btn-danger btn-sm" onClick={doWithdraw} disabled={withdraw.isPending} data-testid="button-confirm-withdraw">{withdraw.isPending ? 'Withdrawing' : 'Withdraw'}</button>
                <button className="btn btn-line btn-sm" onClick={() => setConfirmWithdraw(false)} disabled={withdraw.isPending} data-testid="button-cancel-withdraw">Keep</button>
              </>
            ) : <button className="btn btn-line btn-sm" onClick={() => setConfirmWithdraw(true)} data-testid="button-withdraw-volunteer">Withdraw sign-up</button>}
            {withdrawErr && <span className="text-[13px] text-[#d9232e] w-full" role="alert" data-testid="text-withdraw-error">{withdrawErr}</span>}
          </div>
        )}
        {reg.teamId != null && (() => {
          const registeredTeam = teams.find((t) => t.id === reg.teamId);
          return registeredTeam ? <div className="px-5 pb-4"><TeamSizeNotice memberCount={registeredTeam.memberCount} minimum={e.minTeamSize} maximum={e.maxTeamSize} isRegistered teamId={reg.teamId} /></div> : null;
        })()}
      </div>
    );
  }

  const canRegister = data.registrationOpen && e.status === 'approved' && !locallyClosed;
  if (!canRegister) {
    return (
      <div data-testid="panel-registration">
        {head}
        <div className="p-5 flex items-start gap-3 text-[14.5px]" data-testid="text-registration-closed">
          <Lock size={16} className="mt-0.5 shrink-0 text-[#52524e]" />
          <span>{e.status !== 'approved' ? 'Registration opens only once this event is approved by faculty.' : locallyClosed ? `Registration is closed. The deadline was ${fmtTimestampIST(e.registrationDeadline)}.` : 'Registration is currently unavailable. The event may have changed or lost approval; refresh its details.'}</span>
        </div>
      </div>
    );
  }

  const doRegister = () => {
    if (submitting.current || !canRegister || (isTeam && (!selectedTeam || teamIssue))) return;
    submitting.current = true;
    setRegErr(null);
    register.mutate({ id: e.id, data: { teamId: isTeam ? teamId : null, expectedVersion: e.version } }, {
      onSuccess: (receipt) => {
        qc.setQueryData(key, (old: typeof data) => old ? { ...old, registration: receipt } : old);
        afterChange();
        invalidateTeams(qc, receipt.teamId ?? undefined, e.id);
      },
      onError: (err) => { setRegErr(errMessage(err, 'Registration failed.')); afterChange(); invalidateEvents(qc, e.id); },
      onSettled: () => { submitting.current = false; },
    });
  };

  const doCreate = (ev: React.FormEvent) => {
    ev.preventDefault();
    if (creating.current || !canRegister) return;
    setTeamErr(null);
    const n = name.trim();
    if (n.length < 2 || n.length > 100) { setTeamErr('Team name must be 2 to 100 characters.'); return; }
    creating.current = true;
    createTeam.mutate({ id: e.id, data: { name: n, description: desc.trim() } }, {
      onSuccess: (t) => {
        qc.setQueryData(key, (old: typeof data) => old ? { ...old, teams: old.teams.some((x) => x.id === t.id) ? old.teams : [...old.teams, t] } : old);
        qc.invalidateQueries({ queryKey: key });
        setTeamId(t.id); setName(''); setDesc('');
      },
      onError: (err) => {
        setTeamErr(errMessage(err, 'Could not create team.'));
        qc.invalidateQueries({ queryKey: key });
      },
      onSettled: () => { creating.current = false; },
    });
  };

  return (
    <div data-testid="panel-registration">
      {head}
      <div className="p-5 space-y-5">
        {isTeam && (
          <>
            <div className="border-l-4 border-[#ff3b00] bg-[#f6f5f0] px-4 py-3 text-[14px]" data-testid="text-leader-only">
              Team registration enrolls <strong>only you, the team leader</strong>. Teammates are not registered and must not assume they are on the list.
              <p className="mt-2">Required roster: <strong>{e.minTeamSize}–{e.maxTeamSize} members including leader</strong>. You can create a team now and recruit before registering.</p>
            </div>
            <div className="text-[14px] space-y-2" data-testid="text-team-join-guidance">
              <p>This selector only lists teams you lead. To join someone else's team, pick one under Teams for this event below and choose Join team.</p>
              <button type="button" className="btn btn-line btn-sm" onClick={() => { const s = document.getElementById('event-teams'); s?.scrollIntoView({ behavior: 'smooth', block: 'start' }); s?.focus({ preventScroll: true }); }} data-testid="link-find-team">Find a team to join <ArrowRight size={13} /></button>
              {teamId != null && <Link href={`/workspace/teams/${teamId}`} className="btn btn-line btn-sm ml-2" data-testid="link-manage-selected-team">Manage selected team</Link>}
            </div>
            {teams.length > 0 ? (
              <fieldset>
                <legend className="eyebrow mb-2">Your team for this event</legend>
                <div className="border border-[#d8d6d0]">
                  {teams.map((t) => (
                    <label key={t.id} className={`flex items-start gap-3 px-4 py-3 border-b last:border-b-0 border-[#d8d6d0] cursor-pointer snap ${teamId === t.id ? 'bg-[#111] text-[#f6f5f0]' : 'hover:bg-[#f6f5f0]'}`} data-testid={`option-team-${t.id}`}>
                      <input type="radio" name="team" className="mt-1 accent-[#ff3b00]" checked={teamId === t.id} onChange={() => setTeamId(t.id)} />
                      <span className="min-w-0"><span className="font-semibold break-words">{t.name}</span><span className="block text-[13px] opacity-75">{t.memberCount} on roster · required {e.minTeamSize}–{e.maxTeamSize} including leader</span>{t.description && <span className="block text-[13px] opacity-75 break-words">{t.description}</span>}</span>
                    </label>
                  ))}
                </div>
              </fieldset>
            ) : (
              <form onSubmit={doCreate} className="border border-[#d8d6d0]" data-testid="form-create-team">
                <div className="px-4 py-2 border-b border-[#d8d6d0] eyebrow">Create your team (one per leader per event)</div>
                <div className="p-4 grid gap-4">
                  <div><label htmlFor="team-name" className="eyebrow block mb-2">Team name</label>
                    <input id="team-name" className="field" maxLength={100} value={name} onChange={(x) => setName(x.target.value)} data-testid="input-team-name" /></div>
                  <div><label htmlFor="team-desc" className="eyebrow block mb-2">Description (optional)</label>
                    <textarea id="team-desc" rows={3} className="field" maxLength={1000} value={desc} onChange={(x) => setDesc(x.target.value)} data-testid="input-team-description" /></div>
                  {teamErr && <p className="text-[13px] text-[#d9232e]" role="alert" data-testid="text-team-error">{teamErr}</p>}
                  <button type="submit" className="btn btn-ink btn-sm justify-self-start" disabled={createTeam.isPending} data-testid="button-create-team">{createTeam.isPending ? 'Creating' : 'Create team'} <ArrowRight size={13} /></button>
                </div>
              </form>
            )}
            {selectedTeam && <TeamSizeNotice memberCount={selectedTeam.memberCount} minimum={e.minTeamSize} maximum={e.maxTeamSize} teamId={selectedTeam.id} />}
          </>
        )}
        {isVolunteer && <div className="border-l-4 border-[#0047ff] bg-[#f6f5f0] px-4 py-3 text-[14px]" data-testid="text-volunteer-info">Volunteering is an individual sign-up. No team is needed, and you can withdraw your sign-up later.</div>}
        {regErr && <p className="text-[14px] text-[#d9232e] border-l-4 border-[#d9232e] bg-[#fbeeee] px-4 py-3" role="alert" data-testid="text-register-error">{regErr}</p>}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <span className="mono text-[11px] text-[#52524e]">DEADLINE {fmtTimestampIST(e.registrationDeadline)} / SERVER DECIDES</span>
          <button className="btn btn-signal" onClick={doRegister} disabled={register.isPending || (isTeam && (!selectedTeam || !!teamIssue))} data-testid="button-register">
            {register.isPending ? (isVolunteer ? 'Signing up' : 'Registering') : isTeam ? 'Register as team leader' : isVolunteer ? 'Sign up to volunteer' : 'Register'} <ArrowRight size={14} />
          </button>
        </div>
      </div>
    </div>
  );
}
