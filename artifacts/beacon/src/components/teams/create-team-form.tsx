import { useMemo, useState } from 'react';
import { useLocation } from 'wouter';
import { useQueryClient } from '@tanstack/react-query';
import { useCreateRecruitmentTeam, useListEvents, getListEventsQueryKey } from '@workspace/api-client-react';
import type { RecruitmentTeamInput, TeamPositionInput } from '@workspace/api-client-react';
import { useToast } from '@/hooks/use-toast';
import { errMessage, errStatus } from '@/lib/beacon';
import { fmtEventDate } from '@/lib/events';
import {
  externalInput, invalidateExternalBoard, invalidateTeams, validateDetails, validateExternal, validatePosition,
  type ExternalDraft, type PositionDraft,
} from '@/lib/teams';
import { ExternalBadge, FormError, PositionsEditor } from '@/components/teams/team-bits';

/**
 * Internal: creates a recruitment team for a campus team event (preset from the event page when given).
 * External: the external event details are collected first by the board, then passed in here.
 */
export function CreateTeamForm({ kind, onClose, presetEventId, external, onEditDetails }: {
  kind: 'internal' | 'external'; onClose: () => void; presetEventId?: number;
  external?: ExternalDraft; onEditDetails?: () => void;
}) {
  const qc = useQueryClient();
  const { toast } = useToast();
  const [, setLocation] = useLocation();
  const create = useCreateRecruitmentTeam();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [eventId, setEventId] = useState(presetEventId ? String(presetEventId) : '');
  const [positions, setPositions] = useState<PositionDraft[]>(kind === 'external' ? [{ roleTitle: '', skillsRequired: '', spotsTotal: '1' }] : []);
  const [error, setError] = useState<string | null>(null);

  const events = useListEvents(undefined, { query: { queryKey: getListEventsQueryKey(undefined), enabled: kind === 'internal' } });
  const teamEvents = useMemo(() => (events.data ?? []).filter((e) => e.participationType === 'team'), [events.data]);
  const chosen = teamEvents.find((e) => String(e.id) === eventId);

  const submit = () => {
    setError(null);
    const d = validateDetails(name, description);
    if (d) return setError(d);
    const pos: TeamPositionInput[] = [];
    for (const p of positions) {
      const v = validatePosition(p);
      if (!v.input) return setError(v.error);
      pos.push(v.input);
    }
    let data: RecruitmentTeamInput;
    if (kind === 'internal') {
      if (!chosen) return setError('Choose an approved team event.');
      const seats = pos.reduce((s, p) => s + p.spotsTotal, 0);
      if (chosen.maxTeamSize && seats + 1 > chosen.maxTeamSize) return setError(`Roles total ${seats} spots; with you as leader that exceeds the event max of ${chosen.maxTeamSize}.`);
      data = { name: name.trim(), description: description.trim(), eventId: chosen.id, externalEvent: null, positions: pos };
    } else {
      if (!external) return setError('Add the external event details first.');
      const xe = validateExternal(external);
      if (xe) return setError(xe);
      if (pos.length < 1) return setError('External listings need at least one open role.');
      data = { name: name.trim(), description: description.trim(), eventId: null, externalEvent: externalInput(external), positions: pos };
    }
    create.mutate({ data }, {
      onSuccess: (t) => {
        invalidateTeams(qc, t.id, t.eventId);
        invalidateExternalBoard(qc);
        toast({ title: 'Team created', description: `${t.name} is now listed.` });
        setLocation(`/workspace/teams/${t.id}`);
      },
      onError: (e) => {
        const msg = errMessage(e, 'Could not create the team. Your draft is kept.');
        setError(errStatus(e) === 409 && kind === 'external'
          ? `${msg} Go back to the event details to match the existing edition, or use a different official link for a different edition.`
          : msg);
      },
    });
  };

  return (
    <div className="border-b border-[#111] bg-white snap-in" data-testid={`panel-create-${kind}`}>
      <div className={`px-5 md:px-10 py-3 flex flex-wrap items-center justify-between gap-2 ${kind === 'external' ? 'bg-[#111] text-[#f6f5f0]' : 'bg-[#ff3b00] text-white'}`}>
        <span className="mono text-[11px] tracking-[0.1em]">{kind === 'external' ? 'STEP 2 / YOUR TEAM' : 'NEW RECRUITMENT TEAM'}</span>
        {kind === 'external' && <ExternalBadge />}
      </div>
      <div className="px-5 md:px-10 py-6 grid grid-cols-1 md:grid-cols-12 gap-5">
        {kind === 'internal' ? (
          presetEventId ? (
            chosen ? <p className="md:col-span-12 text-[13.5px] text-[#52524e]" data-testid="text-create-team-size">For <b className="text-[#111]">{chosen.title}</b>. Required to register: {chosen.minTeamSize}–{chosen.maxTeamSize} members including you as leader. Pending requests do not count.</p>
              : events.isLoading ? <div className="md:col-span-12 skeleton-bar h-6" />
              : <div className="md:col-span-12"><FormError msg="This event is not an approved team event, so teams cannot be created for it yet." /></div>
          ) : (
            <div className="md:col-span-12">
              <label htmlFor="ct-event" className="eyebrow block mb-2">Approved team event</label>
              {events.isLoading ? <div className="skeleton-bar h-12" /> : events.error ? (
                <FormError msg="Could not load events." />
              ) : teamEvents.length === 0 ? (
                <p className="text-[14px] text-[#52524e]">No approved team-participation events are listed right now.</p>
              ) : (
                <select id="ct-event" className="field" value={eventId} onChange={(e) => setEventId(e.target.value)} data-testid="select-team-event">
                  <option value="">Select an event</option>
                  {teamEvents.map((e) => <option key={e.id} value={e.id}>{fmtEventDate(e.date)} — {e.title}{e.maxTeamSize ? ` (${e.minTeamSize}–${e.maxTeamSize} incl. leader)` : ''}</option>)}
                </select>
              )}
              {chosen && <p className="text-[13px] text-[#52524e] mt-2" data-testid="text-create-team-size">Required to register: {chosen.minTeamSize}–{chosen.maxTeamSize} members including you as leader. Create the team first, then recruit and accept teammates; pending requests do not count.</p>}
            </div>
          )
        ) : external ? (
          <div className="md:col-span-12 border border-[#d8d6d0] bg-[#f6f5f0] p-4 flex flex-col md:flex-row md:items-center justify-between gap-3" data-testid="panel-external-summary">
            <div className="min-w-0">
              <div className="eyebrow">Event</div>
              <div className="font-bold text-[17px] break-words">{external.eventName}</div>
              <div className="mono text-[11px] text-[#52524e] mt-1 break-all">{fmtEventDate(external.eventDate)} / {external.location.toUpperCase()} / {external.externalLink}</div>
            </div>
            {onEditDetails && <button type="button" className="btn btn-line btn-sm shrink-0" onClick={onEditDetails} data-testid="button-edit-external-details">Change event</button>}
          </div>
        ) : null}
        <div className="md:col-span-5"><label htmlFor="ct-name" className="eyebrow block mb-2">Team name</label>
          <input id="ct-name" className="field" maxLength={100} value={name} onChange={(e) => setName(e.target.value)} data-testid="input-team-name" /></div>
        <div className="md:col-span-7"><label htmlFor="ct-desc" className="eyebrow block mb-2">Team description</label>
          <textarea id="ct-desc" className="field" rows={2} maxLength={1000} value={description} onChange={(e) => setDescription(e.target.value)} data-testid="input-team-description" /></div>
        <div className="md:col-span-12"><PositionsEditor value={positions} onChange={setPositions} min={kind === 'external' ? 1 : 0} /></div>
        {kind === 'internal' && <p className="md:col-span-12 text-[13px] text-[#52524e]">Joining a team never registers members for the event. Only the leader registers, from the event page.</p>}
        {kind === 'external' && <p className="md:col-span-12 text-[13px] text-[#52524e]">External listings bypass faculty review and are always labelled as not faculty approved. Members of other teams for this event are notified in-app.</p>}
        <div className="md:col-span-12"><FormError msg={error} /></div>
        <div className="md:col-span-12 flex flex-wrap gap-3">
          <button className="btn btn-signal" disabled={create.isPending || (kind === 'internal' && !chosen)} onClick={submit} data-testid="button-create-team">{create.isPending ? 'Creating…' : 'Create team'}</button>
          <button className="btn btn-line" onClick={onClose} disabled={create.isPending} data-testid="button-cancel-create">Cancel</button>
        </div>
      </div>
    </div>
  );
}
