import { useState } from 'react';
import { useLocation } from 'wouter';
import { useQueryClient } from '@tanstack/react-query';
import { useDeleteRecruitmentTeam, useUpdateRecruitmentTeam } from '@workspace/api-client-react';
import type { RecruitmentTeam } from '@workspace/api-client-react';
import { useToast } from '@/hooks/use-toast';
import { errMessage } from '@/lib/beacon';
import { externalInput, invalidateExternalBoard, invalidateTeams, validateDetails, validateExternal, type ExternalDraft } from '@/lib/teams';
import { FormError } from '@/components/teams/team-bits';

export function TeamSettings({ team, onDone }: { team: RecruitmentTeam; onDone: () => void }) {
  const qc = useQueryClient();
  const { toast } = useToast();
  const [, setLocation] = useLocation();
  const update = useUpdateRecruitmentTeam();
  const del = useDeleteRecruitmentTeam();
  const [name, setName] = useState(team.name);
  const [description, setDescription] = useState(team.description);
  const [ext, setExt] = useState<ExternalDraft | null>(team.externalEvent ? { ...team.externalEvent, description: team.externalEvent.description ?? '', location: team.externalEvent.location ?? '' } : null);
  const [error, setError] = useState<string | null>(null);

  const save = () => {
    setError(null);
    const d = validateDetails(name, description);
    if (d) return setError(d);
    if (ext) { const x = validateExternal(ext); if (x) return setError(x); }
    update.mutate({ id: team.id, data: { name: name.trim(), description: description.trim(), externalEvent: ext ? externalInput(ext) : null } }, {
      onSuccess: () => { invalidateTeams(qc, team.id, team.eventId); invalidateExternalBoard(qc); toast({ title: 'Team updated' }); onDone(); },
      onError: (e) => setError(errMessage(e, 'Could not save. Your edits are kept.')),
    });
  };
  const remove = () => {
    if (!window.confirm(`Delete ${team.name}? Members and requests are removed. This cannot be undone.`)) return;
    del.mutate({ id: team.id }, {
      onSuccess: () => { invalidateTeams(qc, undefined, team.eventId); qc.removeQueries({ queryKey: [`/api/teams/${team.id}`] }); toast({ title: 'Team deleted' }); setLocation(team.externalEvent ? '/workspace/external-events' : team.eventId ? `/workspace/events/${team.eventId}` : '/workspace/teams'); },
      onError: (e) => setError(errMessage(e, 'Could not delete. A team registered for its event cannot be deleted.')),
    });
  };

  return (
    <section className="border-b border-[#111] bg-white snap-in" data-testid="panel-team-settings">
      <div className="bg-[#ff3b00] text-white mono text-[11px] tracking-[0.1em] px-5 md:px-10 py-2">EDIT TEAM</div>
      <div className="px-5 md:px-10 py-6 grid grid-cols-1 md:grid-cols-12 gap-4">
        <div className="md:col-span-5"><label htmlFor="ts-name" className="eyebrow block mb-2">Team name</label>
          <input id="ts-name" className="field" maxLength={100} value={name} onChange={(e) => setName(e.target.value)} data-testid="input-edit-team-name" /></div>
        <div className="md:col-span-7"><label htmlFor="ts-desc" className="eyebrow block mb-2">Description</label>
          <textarea id="ts-desc" className="field" rows={2} maxLength={1000} value={description} onChange={(e) => setDescription(e.target.value)} data-testid="input-edit-team-description" /></div>
        {ext && <>
          <div className="md:col-span-6"><label htmlFor="ts-xn" className="eyebrow block mb-2">External event name</label>
            <input id="ts-xn" className="field" maxLength={200} value={ext.eventName} onChange={(e) => setExt({ ...ext, eventName: e.target.value })} data-testid="input-edit-external-name" /></div>
          <div className="md:col-span-2"><label htmlFor="ts-xd" className="eyebrow block mb-2">Date</label>
            <input id="ts-xd" type="date" className="field mono text-[13px]" value={ext.eventDate} onChange={(e) => setExt({ ...ext, eventDate: e.target.value })} data-testid="input-edit-external-date" /></div>
          <div className="md:col-span-4"><label htmlFor="ts-xl" className="eyebrow block mb-2">Official link</label>
            <input id="ts-xl" className="field mono text-[13px]" maxLength={2000} value={ext.externalLink} onChange={(e) => setExt({ ...ext, externalLink: e.target.value })} data-testid="input-edit-external-link" /></div>
          <div className="md:col-span-8"><label htmlFor="ts-xloc" className="eyebrow block mb-2">Location / destination</label>
            <input id="ts-xloc" className="field" maxLength={300} value={ext.location} onChange={(e) => setExt({ ...ext, location: e.target.value })} data-testid="input-edit-external-location" /></div>
          <div className="md:col-span-12"><label htmlFor="ts-xdesc" className="eyebrow block mb-2">Event description</label>
            <textarea id="ts-xdesc" className="field" rows={3} maxLength={5000} value={ext.description} onChange={(e) => setExt({ ...ext, description: e.target.value })} data-testid="input-edit-external-description" /></div>
          <p className="md:col-span-12 text-[13px] text-[#52524e]">Teams sharing an official link are grouped as one event; the details must match that edition or the server will ask you to resolve the mismatch. Changing the official link or event date removes this team's links to old travel routes. The trips and other teams' links remain.</p>
        </>}
        <div className="md:col-span-12"><FormError msg={error} /></div>
        <div className="md:col-span-12 flex flex-wrap gap-3">
          <button className="btn btn-signal" disabled={update.isPending} onClick={save} data-testid="button-save-team">{update.isPending ? 'Saving…' : 'Save changes'}</button>
          <button className="btn btn-line" disabled={update.isPending} onClick={onDone} data-testid="button-cancel-edit-team">Cancel</button>
          <button className="btn btn-danger md:ml-auto" disabled={del.isPending} onClick={remove} data-testid="button-delete-team">{del.isPending ? 'Deleting…' : 'Delete team'}</button>
        </div>
      </div>
    </section>
  );
}
