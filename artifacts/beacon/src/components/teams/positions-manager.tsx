import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { useCreateTeamPosition, useDeleteTeamPosition, useUpdateTeamPosition } from '@workspace/api-client-react';
import type { RecruitmentTeam, TeamPosition } from '@workspace/api-client-react';
import { useToast } from '@/hooks/use-toast';
import { errMessage, pad } from '@/lib/beacon';
import { EMPTY_POSITION, invalidateTeams, validatePosition, type PositionDraft } from '@/lib/teams';
import { FormError } from '@/components/teams/team-bits';

function PositionForm({ initial, pending, onSave, onCancel, error }: { initial: PositionDraft; pending: boolean; onSave: (d: PositionDraft) => void; onCancel: () => void; error: string | null }) {
  const [d, setD] = useState(initial);
  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-2 px-5 md:px-10 py-4 border-b border-[#d8d6d0] bg-[#f6f5f0] snap-in">
      <input className="field min-w-0 xl:col-span-4" placeholder="Role title" maxLength={100} value={d.roleTitle} onChange={(e) => setD((current) => ({ ...current, roleTitle: e.target.value }))} data-testid="input-role-title" />
      <input className="field min-w-0 xl:col-span-4" placeholder="Skills required" maxLength={500} value={d.skillsRequired} onChange={(e) => setD((current) => ({ ...current, skillsRequired: e.target.value }))} data-testid="input-role-skills" />
      <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto_auto] gap-2 xl:col-span-4">
        <input className="field min-w-0 mono text-center" type="text" inputMode="numeric" pattern="[0-9]*" maxLength={2} aria-label="Spots available"
          value={d.spotsTotal} onChange={(e) => setD((current) => ({ ...current, spotsTotal: e.target.value.replace(/\D/g, '').slice(0, 2) }))} data-testid="input-role-spots" />
        <button type="button" className="btn btn-signal btn-sm h-12 min-w-[5rem] justify-center whitespace-nowrap px-3" disabled={pending} onClick={() => onSave(d)} data-testid="button-save-role">{pending ? 'Saving…' : 'Save'}</button>
        <button type="button" className="btn btn-line btn-sm h-12 min-w-[5rem] justify-center whitespace-nowrap px-3" disabled={pending} onClick={onCancel} data-testid="button-cancel-role">Cancel</button>
      </div>
      {error && <div className="min-w-0 xl:col-span-12"><FormError msg={error} /></div>}
    </div>
  );
}

export function PositionsManager({ team, isLeader }: { team: RecruitmentTeam; isLeader: boolean }) {
  const qc = useQueryClient();
  const { toast } = useToast();
  const create = useCreateTeamPosition();
  const update = useUpdateTeamPosition();
  const del = useDeleteTeamPosition();
  const [editing, setEditing] = useState<number | 'new' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const pendingFor = (p: TeamPosition) => team.applications.some((a) => a.positionId === p.id && a.status === 'pending');
  const done = (title: string) => { invalidateTeams(qc, team.id, team.eventId); setEditing(null); setError(null); toast({ title }); };

  const save = (d: PositionDraft, p?: TeamPosition) => {
    const v = validatePosition(d);
    if (!v.input) return setError(v.error);
    if (p && v.input.spotsTotal < p.spotsFilled) return setError(`Spots cannot drop below the ${p.spotsFilled} already filled.`);
    if (p) update.mutate({ id: team.id, positionId: p.id, data: v.input }, { onSuccess: () => done('Role updated'), onError: (e) => setError(errMessage(e, 'Could not save. Your edits are kept.')) });
    else create.mutate({ id: team.id, data: v.input }, { onSuccess: () => done('Role added'), onError: (e) => setError(errMessage(e, 'Could not add. Your draft is kept.')) });
  };
  const remove = (p: TeamPosition) => {
    if (!window.confirm(`Delete the ${p.roleTitle} role?`)) return;
    del.mutate({ id: team.id, positionId: p.id }, { onSuccess: () => done('Role deleted'), onError: (e) => toast({ title: 'Could not delete role', description: errMessage(e), variant: 'destructive' }) });
  };

  return (
    <section className="border-b border-[#d8d6d0]" data-testid="section-positions">
      <div className="px-5 md:px-10 py-4 border-b border-[#d8d6d0] flex items-center gap-3">
        <span className="mono text-[11px] text-[#ff3b00]">01</span><span className="eyebrow">Role openings</span>
        {isLeader && editing === null && <button className="btn btn-line btn-sm ml-auto" onClick={() => { setError(null); setEditing('new'); }} data-testid="button-add-role"><Plus size={13} /> Add role</button>}
      </div>
      {editing === 'new' && <PositionForm initial={EMPTY_POSITION} pending={create.isPending} error={error} onSave={(d) => save(d)} onCancel={() => setEditing(null)} />}
      {team.positions.length === 0 && editing !== 'new' && <p className="px-5 md:px-10 py-6 text-[14px] text-[#52524e]">No roles listed yet.</p>}
      {team.positions.map((p, i) => editing === p.id ? (
        <PositionForm key={p.id} initial={{ roleTitle: p.roleTitle, skillsRequired: p.skillsRequired, spotsTotal: String(p.spotsTotal) }} pending={update.isPending} error={error} onSave={(d) => save(d, p)} onCancel={() => setEditing(null)} />
      ) : (
        <div key={p.id} className="grid grid-cols-12 gap-3 px-5 md:px-10 py-4 border-b border-[#d8d6d0] bg-white items-center" data-testid={`row-position-${p.id}`}>
          <span className="col-span-2 md:col-span-1 mono text-[11px] text-[#ff3b00]">{pad(i + 1)}</span>
          <div className="col-span-10 md:col-span-5"><div className="font-semibold">{p.roleTitle}</div><div className="text-[13px] text-[#52524e]">{p.skillsRequired || 'No specific skills listed'}</div></div>
          <div className="col-span-6 md:col-span-3 mono text-[12px]">
            <span className={p.spotsFilled >= p.spotsTotal ? 'text-[#52524e]' : 'text-[#008a4b]'}>{pad(p.spotsFilled)} / {pad(p.spotsTotal)} FILLED</span>
          </div>
          {isLeader && (
            <div className="col-span-6 md:col-span-3 flex gap-2 justify-end">
              <button className="btn btn-line btn-sm" aria-label="Edit role" disabled={editing !== null} onClick={() => { setError(null); setEditing(p.id); }} data-testid={`button-edit-role-${p.id}`}><Pencil size={13} /></button>
              <button className="btn btn-danger btn-sm" aria-label="Delete role" disabled={del.isPending || p.spotsFilled > 0 || pendingFor(p)}
                title={p.spotsFilled > 0 || pendingFor(p) ? 'Roles with members or pending requests cannot be deleted' : undefined}
                onClick={() => remove(p)} data-testid={`button-delete-role-${p.id}`}><Trash2 size={13} /></button>
            </div>
          )}
        </div>
      ))}
    </section>
  );
}
