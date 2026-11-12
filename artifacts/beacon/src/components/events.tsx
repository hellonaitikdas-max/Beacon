import { useState, type ReactNode } from 'react';
import { Link } from 'wouter';
import { AlertTriangle, ArrowRight, Lock } from 'lucide-react';
import { EventSaveActions } from '@/components/save-actions';
import type { CampusEvent, EventStatus } from '@workspace/api-client-react';
import {
  CATEGORIES, CATEGORY_LABEL, EMPTY_FORM, PARTICIPATION_LABEL, PARTICIPATION_TYPES, STATUS_LABEL, STATUS_STYLE, dateParts, todayIST, validateEvent,
  type EventFormState, type FormErrors,
} from '@/lib/events';
import type { EventInput } from '@workspace/api-client-react';
import { VenuePicker } from '@/components/venues/venue-picker';
import { PocPicker } from '@/components/poc-picker';

export function StatusTag({ status }: { status: EventStatus }) {
  return (
    <span className={`mono inline-flex items-center h-6 px-2 text-[10.5px] font-semibold tracking-[0.1em] uppercase whitespace-nowrap ${STATUS_STYLE[status]}`} data-testid={`status-event-${status}`}>
      {STATUS_LABEL[status]}
    </span>
  );
}

export function CategoryTag({ category, customCategory }: { category: CampusEvent['category']; customCategory?: string | null }) {
  const label = category === 'other' && customCategory?.trim() ? customCategory.trim() : CATEGORY_LABEL[category];
  return <span className="mono text-[10px] tracking-[0.1em] uppercase border border-current px-1.5 py-0.5">{label}</span>;
}

export function EmptyBlock({ code, title, body, children }: { code: string; title: string; body: string; children?: ReactNode }) {
  return (
    <div className="border border-dashed border-[#111] bg-white grid-guides" data-testid="panel-empty">
      <div className="relative z-10 p-8 md:p-12">
        <div className="mono text-[11px] tracking-[0.1em] text-[#ff3b00]">{code}</div>
        <p className="text-[26px] md:text-[34px] font-extrabold tracking-[-0.04em] leading-[1] mt-4 max-w-[22ch]">{title}</p>
        <p className="text-[15px] text-[#3a3a37] mt-3 max-w-[52ch]">{body}</p>
        {children && <div className="mt-6 flex flex-wrap gap-3">{children}</div>}
      </div>
    </div>
  );
}

export function OrganiserGate() {
  return (
    <div className="px-5 md:px-10 py-10">
      <div className="max-w-xl border border-[#111] bg-white" data-testid="panel-organiser-gate">
        <div className="bg-[#ff3b00] text-white mono text-[11px] tracking-[0.1em] px-4 py-2 flex items-center gap-2"><Lock size={12} /> ORGANISER MODE REQUIRED</div>
        <div className="p-6">
          <p className="text-[20px] font-bold tracking-tight">Switch on organiser mode to submit or edit events.</p>
          <p className="text-[15px] text-[#3a3a37] mt-2">You are browsing as a member. Organiser mode is a toggle on your membership page; it takes one click and can be turned off later.</p>
          <Link href="/workspace/profile" className="btn btn-signal btn-sm mt-5" data-testid="link-enable-organiser">Enable organiser mode <ArrowRight size={14} /></Link>
        </div>
      </div>
    </div>
  );
}

export function EventRow({ e, right, testid, href }: { e: CampusEvent; right?: ReactNode; testid?: string; href?: string }) {
  const d = dateParts(e.date);
  const to = href ?? `/workspace/events/${e.id}`;
  return (
    <div className="grid grid-cols-[64px_1fr] md:grid-cols-[96px_1fr_auto] border-b border-[#d8d6d0] bg-white accent-bar" data-testid={testid ?? `row-event-${e.id}`}>
      <Link href={to} className="border-r border-[#d8d6d0] flex flex-col items-center justify-center py-4 hover:bg-[#111] hover:text-[#f6f5f0] snap" data-testid={`link-event-date-${e.id}`}>
        <span className="mono text-[10px] tracking-[0.1em] text-[#ff3b00]">{d.dow}</span>
        <span className="mono text-[26px] md:text-[34px] font-bold leading-none tracking-[-0.05em]">{d.day}</span>
        <span className="mono text-[10px] tracking-[0.1em]">{d.month}</span>
      </Link>
      <div className="p-4 md:px-6 min-w-0">
        <div className="flex flex-wrap items-center gap-2"><CategoryTag category={e.category} customCategory={e.customCategory} /><span className="mono text-[11px] text-[#52524e]">{e.startTime}–{e.endTime} IST</span></div>
        <Link href={to} className="block text-[18px] md:text-[20px] font-bold tracking-[-0.02em] leading-tight mt-2 hover:text-[#ff3b00] snap break-words" data-testid={`link-event-${e.id}`}>{e.title}</Link>
        <div className="text-[13.5px] text-[#52524e] mt-1 truncate">{e.venue} · by {e.organiserName}</div>
        {e.status === 'approved' && <EventSaveActions e={e} compact />}
        {right && <div className="md:hidden mt-3">{right}</div>}
      </div>
      {right && <div className="hidden md:flex items-center gap-2 px-6 border-l border-[#d8d6d0]">{right}</div>}
    </div>
  );
}

export function ListSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div className="border-t border-[#d8d6d0]" aria-busy="true">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="grid grid-cols-[64px_1fr] md:grid-cols-[96px_1fr] border-b border-[#d8d6d0] bg-white">
          <div className="border-r border-[#d8d6d0] h-24 p-4"><div className="h-full skeleton-bar" /></div>
          <div className="p-5"><div className="h-3 w-24 skeleton-bar" /><div className="h-5 w-2/3 skeleton-bar mt-3" /><div className="h-3 w-1/3 skeleton-bar mt-3 opacity-60" /></div>
        </div>
      ))}
    </div>
  );
}

function Field({ id, label, error, hint, children, className = '' }: { id: string; label: string; error?: string; hint?: string; children: ReactNode; className?: string }) {
  return (
    <div className={className}>
      <label htmlFor={id} className="eyebrow block mb-2">{label}</label>
      {children}
      {error ? <p id={`${id}-err`} className="text-[13px] text-[#d9232e] mt-1.5" role="alert">{error}</p> : hint ? <p className="mono text-[11px] text-[#52524e] mt-1.5">{hint}</p> : null}
    </div>
  );
}

export function EventForm({
  initial = EMPTY_FORM, submitLabel, pending, serverError, approvedWarning = false, onSubmit, onCancel, manage = false,
}: {
  initial?: EventFormState; submitLabel: string; pending: boolean; serverError?: ReactNode; approvedWarning?: boolean; manage?: boolean;
  onSubmit: (input: EventInput) => void; onCancel: () => void;
}) {
  const [f, setF] = useState<EventFormState>(initial);
  const [errors, setErrors] = useState<FormErrors>({});
  const [ack, setAck] = useState(false);
  const set = <K extends keyof EventFormState>(k: K, v: EventFormState[K]) => {
    setF((p) => ({ ...p, [k]: v }));
    setErrors((p) => {
      const next = { ...p };
      delete next[k];
      if (k === 'minTeamSize' || k === 'maxTeamSize') {
        delete next.minTeamSize;
        delete next.maxTeamSize;
      }
      return next;
    });
  };
  const today = todayIST();
  const a = (k: keyof EventFormState) => ({ 'aria-invalid': !!errors[k], 'aria-describedby': errors[k] ? `ev-${k}-err` : undefined });

  const submit = (ev: React.FormEvent) => {
    ev.preventDefault();
    const r = validateEvent(f);
    setErrors(r.errors);
    if (!r.input) return;
    if (approvedWarning && !ack) return;
    onSubmit(r.input);
  };

  return (
    <form onSubmit={submit} noValidate className="border border-[#111] bg-white" data-testid="form-event">
      <div className="bg-[#111] text-[#f6f5f0] px-5 h-10 flex items-center justify-between mono text-[11px] tracking-[0.1em]">
        <span>EVENT MANIFEST</span><span className="text-[#ff3b00]">ALL TIMES IST / UTC+05:30</span>
      </div>
      <div className="p-5 md:p-8 grid grid-cols-1 md:grid-cols-6 gap-x-6 gap-y-6">
        <Field id="ev-title" label="Title" error={errors.title} className="md:col-span-6">
          <input id="ev-title" className="field" maxLength={180} value={f.title} onChange={(e) => set('title', e.target.value)} {...a('title')} data-testid="input-title" />
        </Field>
        <Field id="ev-category" label="Category" error={errors.category} className="md:col-span-2">
          <select id="ev-category" className="field" value={f.category} onChange={(e) => {
            const category = e.target.value as EventFormState['category'];
            set('category', category);
            if (category !== 'other') set('customCategory', '');
          }} {...a('category')} data-testid="select-category">
            <option value="">Select</option>
            {CATEGORIES.map((c) => <option key={c} value={c}>{CATEGORY_LABEL[c]}</option>)}
          </select>
        </Field>
        {f.category === 'other' && (
          <Field id="ev-custom-category" label="Category name" error={errors.customCategory} className="md:col-span-2">
            <input id="ev-custom-category" className="field" maxLength={80} value={f.customCategory} onChange={(e) => set('customCategory', e.target.value)}
              placeholder="Type the category" aria-invalid={!!errors.customCategory}
              aria-describedby={errors.customCategory ? 'ev-custom-category-err' : undefined} data-testid="input-custom-category" />
          </Field>
        )}
        <Field id="ev-venue" label="Venue" error={errors.venue} className={f.category === 'other' ? 'md:col-span-2' : 'md:col-span-4'}>
          <VenuePicker venueId={f.venueId} venueName={f.venue} invalid={!!errors.venue} manage={manage}
            onChange={(id, name) => { setF((p) => ({ ...p, venueId: id, venue: name })); setErrors((p) => { const n = { ...p }; delete n.venue; return n; }); }} />
        </Field>
        <Field id="ev-date" label="Date (IST)" error={errors.date} className="md:col-span-2">
          <input id="ev-date" type="date" min={today} className="field mono" value={f.date} onChange={(e) => set('date', e.target.value)} {...a('date')} data-testid="input-date" />
        </Field>
        <Field id="ev-startTime" label="Starts (IST)" error={errors.startTime} className="md:col-span-2">
          <input id="ev-startTime" type="time" className="field mono" value={f.startTime} onChange={(e) => set('startTime', e.target.value)} {...a('startTime')} data-testid="input-start-time" />
        </Field>
        <Field id="ev-endTime" label="Ends (IST)" error={errors.endTime} className="md:col-span-2">
          <input id="ev-endTime" type="time" className="field mono" value={f.endTime} onChange={(e) => set('endTime', e.target.value)} {...a('endTime')} data-testid="input-end-time" />
        </Field>
        <Field id="ev-deadline" label="Registration deadline (IST)" error={errors.deadline} hint="Must be in the future and no later than the event start." className="md:col-span-3">
          <input id="ev-deadline" type="datetime-local" className="field mono" value={f.deadline} onChange={(e) => set('deadline', e.target.value)} {...a('deadline')} data-testid="input-deadline" />
        </Field>
        <fieldset className="md:col-span-3">
          <legend className="eyebrow mb-2">Participation</legend>
          <div className="grid grid-cols-3 border border-[#d8d6d0]">
            {PARTICIPATION_TYPES.map((p) => (
              <button type="button" key={p} aria-pressed={f.participationType === p}
                onClick={() => setF((s) => ({ ...s, participationType: p, minTeamSize: p !== 'team' ? '' : s.minTeamSize || '2', maxTeamSize: p !== 'team' ? '' : s.maxTeamSize || '4' }))}
                className={`h-12 mono text-[11px] tracking-[0.1em] uppercase snap ${p !== 'individual' ? 'border-l border-[#d8d6d0]' : ''} ${f.participationType === p ? 'bg-[#111] text-white' : 'bg-white hover:bg-[#f6f5f0]'}`}
                data-testid={`toggle-participation-${p}`}>{PARTICIPATION_LABEL[p]}</button>
            ))}
          </div>
          {f.participationType === 'volunteer' && <p className="mono text-[11px] text-[#52524e] mt-1.5">Volunteers sign up individually and may withdraw their sign-up. No team sizes.</p>}
        </fieldset>
        {f.participationType === 'team' && (
          <>
          <Field id="ev-minTeamSize" label="Min team size" error={errors.minTeamSize} hint="Includes leader and accepted teammates." className="md:col-span-3">
            <input id="ev-minTeamSize" type="number" min={1} max={Number(f.maxTeamSize) || 100} step={1} className="field mono" value={f.minTeamSize} onChange={(e) => set('minTeamSize', e.target.value)} {...a('minTeamSize')} data-testid="input-min-team-size" />
          </Field>
          <Field id="ev-maxTeamSize" label="Max team size" error={errors.maxTeamSize} hint="2 to 100, including leader." className="md:col-span-3">
            <input id="ev-maxTeamSize" type="number" min={2} max={100} step={1} className="field mono" value={f.maxTeamSize} onChange={(e) => set('maxTeamSize', e.target.value)} {...a('maxTeamSize')} data-testid="input-max-team-size" />
          </Field>
          </>
        )}
        <Field id="ev-pocs" label="Points of contact (optional)" hint="Each person is invited through notifications. Only accepted contacts are shown publicly; it grants no organiser rights." className="md:col-span-6">
          <PocPicker value={f.pocs} onChange={(v) => setF((p) => ({ ...p, pocs: v }))} />
        </Field>
        <Field id="ev-description" label="Description" error={errors.description} hint={`${f.description.trim().length} / 10000`} className="md:col-span-6">
          <textarea id="ev-description" rows={7} className="field" maxLength={10000} value={f.description} onChange={(e) => set('description', e.target.value)} {...a('description')} data-testid="input-description" />
        </Field>
      </div>
      {approvedWarning && (
        <div className="mx-5 md:mx-8 mb-6 border border-[#d9232e] bg-[#fbeeee]" data-testid="panel-approved-warning">
          <div className="bg-[#d9232e] text-white mono text-[11px] tracking-[0.1em] px-4 py-2 flex items-center gap-2"><AlertTriangle size={12} /> THIS EVENT IS LIVE</div>
          <label className="p-4 flex items-start gap-3 text-[14.5px] cursor-pointer">
            <input type="checkbox" className="mt-1 accent-[#d9232e] w-4 h-4" checked={ack} onChange={(e) => setAck(e.target.checked)} data-testid="checkbox-ack-approved" />
            <span>Saving any change removes this event from the approved timetable and sends it back to faculty review. It stays hidden from members until approved again.</span>
          </label>
        </div>
      )}
      {serverError && <div className="mx-5 md:mx-8 mb-6">{serverError}</div>}
      <div className="border-t border-[#d8d6d0] p-5 md:px-8 flex flex-col-reverse sm:flex-row sm:justify-end gap-3">
        <button type="button" className="btn btn-line" onClick={onCancel} data-testid="button-cancel">Cancel</button>
        <button type="submit" className="btn btn-signal" disabled={pending || (approvedWarning && !ack)} data-testid="button-submit-event">
          {pending ? 'Submitting' : submitLabel} <ArrowRight size={14} />
        </button>
      </div>
    </form>
  );
}
