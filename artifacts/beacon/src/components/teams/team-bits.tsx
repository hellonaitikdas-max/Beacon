import type { ReactNode } from 'react';
import { Link } from 'wouter';
import { ArrowRight, ExternalLink, Plus, X } from 'lucide-react';
import type { RecruitmentTeam, TeamApplicationStatus } from '@workspace/api-client-react';
import { EXTERNAL_LABEL, safeHref, type PositionDraft } from '@/lib/teams';
import { fmtEventDate } from '@/lib/events';
import { pad } from '@/lib/beacon';

export function ExternalBadge({ large = false }: { large?: boolean }) {
  return (
    <span className={`inline-flex items-center bg-[#d9232e] text-white mono font-bold tracking-[0.08em] ${large ? 'text-[12px] px-3 py-2' : 'text-[10px] px-2 py-1'}`} data-testid="badge-external">
      {EXTERNAL_LABEL}
    </span>
  );
}

export function RecruitTag({ open }: { open: boolean }) {
  return (
    <span className={`mono text-[10px] tracking-[0.08em] px-2 py-1 ${open ? 'bg-[#008a4b] text-white' : 'bg-[#111] text-[#f6f5f0]'}`} data-testid="status-recruitment">
      {open ? 'RECRUITING' : 'CLOSED'}
    </span>
  );
}

const APP_STYLE: Record<TeamApplicationStatus, string> = {
  pending: 'bg-[#e5a000] text-[#111]', accepted: 'bg-[#008a4b] text-white', declined: 'bg-[#d9232e] text-white',
};
export function AppStatusTag({ status }: { status: TeamApplicationStatus }) {
  return <span className={`mono text-[10px] tracking-[0.08em] px-2 py-1 uppercase ${APP_STYLE[status]}`} data-testid={`status-application-${status}`}>{status}</span>;
}

export function SafeLink({ url, children }: { url: string; children?: ReactNode }) {
  const href = safeHref(url);
  if (!href) return <span className="mono text-[12px] text-[#d9232e]">Invalid link</span>;
  return (
    <a href={href} target="_blank" rel="noopener noreferrer nofollow" className="inline-flex items-center gap-1.5 mono text-[12px] underline underline-offset-4 hover:text-[#ff3b00] snap break-all" data-testid="link-external-official">
      {children ?? 'Official page'} <ExternalLink size={12} />
    </a>
  );
}

export function TeamRow({ t, meId }: { t: RecruitmentTeam; meId: number }) {
  const open = t.positions.reduce((s, p) => s + Math.max(0, p.spotsTotal - p.spotsFilled), 0);
  const ext = !!t.externalEvent;
  return (
    <Link href={`/workspace/teams/${t.id}`} className="accent-bar cell-invert grid grid-cols-1 md:grid-cols-12 gap-3 px-5 md:px-10 py-5 border-b border-[#d8d6d0] bg-white" data-testid={`row-team-${t.id}`}>
      <div className="md:col-span-2 mono text-[12px]">
        {ext ? fmtEventDate(t.externalEvent!.eventDate) : <span className="eyebrow">Internal</span>}
      </div>
      <div className="md:col-span-6 min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          {ext && <ExternalBadge />}
          <RecruitTag open={t.recruitmentOpen} />
          {t.leaderId === meId && <span className="mono text-[10px] tracking-[0.08em] px-2 py-1 border border-current">LEADER</span>}
        </div>
        <div className="text-[20px] font-bold tracking-[-0.02em] mt-2 truncate">{t.name}</div>
        <div className="muted-ink text-[13px] text-[#52524e] mt-1 truncate">
          {ext ? t.externalEvent!.eventName : t.eventTitle ?? 'Internal event'} / led by {t.leaderName}
        </div>
      </div>
      <div className="md:col-span-3 mono text-[12px] flex md:flex-col gap-3 md:gap-1">
        <span>{pad(t.roster.length)} ON ROSTER{t.maxTeamSize ? ` / ${t.minTeamSize === null ? 'MAX ' : `${pad(t.minTeamSize)}–`}${pad(t.maxTeamSize)}` : ''}</span>
        <span className="text-[#ff3b00]">{pad(open)} OPEN SPOTS</span>
      </div>
      <div className="md:col-span-1 flex md:justify-end items-center gap-2">
        <span className="mono text-[10px]">{t.leaderId === meId ? 'MANAGE' : t.recruitmentOpen ? 'JOIN TEAM' : 'VIEW TEAM'}</span>
        <ArrowRight size={16} className="shrink-0" />
      </div>
    </Link>
  );
}

export function PositionsEditor({ value, onChange, min }: { value: PositionDraft[]; onChange: (v: PositionDraft[]) => void; min: number }) {
  const set = (i: number, k: keyof PositionDraft, v: string) => onChange(value.map((p, j) => (j === i ? { ...p, [k]: v } : p)));
  return (
    <div>
      <div className="flex items-center justify-between">
        <span className="eyebrow">Open roles {min > 0 ? `(at least ${min})` : '(optional)'}</span>
        <button type="button" className="btn btn-line btn-sm" disabled={value.length >= 20}
          onClick={() => onChange([...value, { roleTitle: '', skillsRequired: '', spotsTotal: '1' }])} data-testid="button-add-position-draft">
          <Plus size={13} /> Add role
        </button>
      </div>
      <div className="mt-3 border-t border-[#d8d6d0]">
        {value.length === 0 && <p className="text-[13px] text-[#52524e] py-3">No roles yet. You can add them after creating the team.</p>}
        {value.map((p, i) => (
          <div key={i} className="grid grid-cols-12 gap-2 py-3 border-b border-[#d8d6d0]">
            <span className="col-span-12 xl:col-span-1 mono text-[11px] text-[#ff3b00] xl:pt-4">{pad(i + 1)}</span>
            <input className="field col-span-12 min-w-0 xl:col-span-4" placeholder="Role title, e.g. Frontend dev" maxLength={100} value={p.roleTitle} onChange={(e) => set(i, 'roleTitle', e.target.value)} data-testid={`input-position-title-${i}`} />
            <input className="field col-span-12 min-w-0 xl:col-span-4" placeholder="Skills required" maxLength={500} value={p.skillsRequired} onChange={(e) => set(i, 'skillsRequired', e.target.value)} data-testid={`input-position-skills-${i}`} />
            <input className="field col-span-8 min-w-0 mono text-center xl:col-span-2" type="text" inputMode="numeric" pattern="[0-9]*" maxLength={2} aria-label="Spots"
              value={p.spotsTotal} onChange={(e) => set(i, 'spotsTotal', e.target.value.replace(/\D/g, '').slice(0, 2))} data-testid={`input-position-spots-${i}`} />
            <button type="button" className="col-span-4 xl:col-span-1 btn btn-danger btn-sm h-12 justify-center" aria-label="Remove role"
              onClick={() => onChange(value.filter((_, j) => j !== i))} data-testid={`button-remove-position-draft-${i}`}><X size={14} /></button>
          </div>
        ))}
      </div>
    </div>
  );
}

export function FormError({ msg }: { msg: string | null }) {
  if (!msg) return null;
  return <div className="border-l-4 border-[#d9232e] bg-[#fbeeee] px-4 py-3 text-[14px] text-[#8e1219]" role="alert" data-testid="text-form-error">{msg}</div>;
}
