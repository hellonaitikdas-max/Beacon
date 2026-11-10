import { useState, type ReactNode } from 'react';
import type { TravelEventOption, TravelKind, TravelRouteInput } from '@workspace/api-client-react';
import { fmtEventDate, todayIST } from '@/lib/events';
import { EMPTY_ROUTE, KIND_LABEL, validateRoute, type RouteErrors, type RouteForm } from '@/lib/travel';

function Field({ label, error, children, id }: { label: string; error?: string; children: ReactNode; id: string }) {
  return (
    <label className="block" htmlFor={id}>
      <span className="mono text-[11px] tracking-[0.08em] uppercase text-[#52524e]">{label}</span>
      <div className="mt-2">{children}</div>
      {error && <span className="block text-[12.5px] text-[#d9232e] mt-1.5" data-testid={`error-${id}`}>{error}</span>}
    </label>
  );
}

export function RouteFormView({
  initial = EMPTY_ROUTE, events, currentEvent, eventLocked, submitting, submitLabel, serverError, onSubmit, onCancel, extra,
}: {
  initial?: RouteForm; events: TravelEventOption[]; currentEvent?: { key: string; label: string } | null; eventLocked?: boolean;
  submitting: boolean; submitLabel: string; serverError?: string | null; onSubmit: (input: TravelRouteInput) => void; onCancel: () => void; extra?: ReactNode;
}) {
  const [f, setF] = useState<RouteForm>(initial);
  const [errors, setErrors] = useState<RouteErrors>({});
  const set = <K extends keyof RouteForm>(k: K, v: RouteForm[K]) => {
    setF((p) => ({ ...p, [k]: v }));
    setErrors((p) => { const next = { ...p }; delete next[k]; return next; });
  };
  const keys = new Set(events.map((e) => e.key));
  const showCurrent = currentEvent && !keys.has(currentEvent.key);

  const submit = (ev: React.FormEvent) => {
    ev.preventDefault();
    const { errors: e, input } = validateRoute(f);
    setErrors(e);
    if (input) onSubmit(input);
  };

  return (
    <form onSubmit={submit} className="p-5 md:p-10 grid gap-6 max-w-3xl" noValidate data-testid="form-route">
      <div className="grid grid-cols-2 border border-[#111]" role="group" aria-label="Trip listing type">
        {(['ride_needed', 'ride_offered'] as TravelKind[]).map((k) => (
          <button type="button" key={k} onClick={() => set('type', k)} aria-pressed={f.type === k}
            className={`h-12 mono text-[12px] tracking-[0.08em] uppercase snap ${f.type === k ? 'bg-[#111] text-[#f6f5f0]' : 'bg-white hover:bg-[#f6f5f0]'}`} data-testid={`button-type-${k}`}>{KIND_LABEL[k]}</button>
        ))}
      </div>
      <div className="grid md:grid-cols-2 gap-5">
        <Field label="From" id="origin" error={errors.origin}><input id="origin" className="field" value={f.origin} maxLength={200} onChange={(e) => set('origin', e.target.value)} placeholder="Main gate, north campus" data-testid="input-origin" /></Field>
        <Field label="To" id="destination" error={errors.destination}><input id="destination" className="field" value={f.destination} maxLength={200} onChange={(e) => set('destination', e.target.value)} placeholder="Pune Junction" data-testid="input-destination" /></Field>
        <Field label="Date" id="travelDate" error={errors.travelDate}><input id="travelDate" type="date" min={todayIST()} className="field" value={f.travelDate} onChange={(e) => set('travelDate', e.target.value)} data-testid="input-travel-date" /></Field>
        <Field label="Departure (IST)" id="travelTime" error={errors.travelTime}><input id="travelTime" type="time" className="field" value={f.travelTime} onChange={(e) => set('travelTime', e.target.value)} data-testid="input-travel-time" /></Field>
        <Field label={f.type === 'ride_offered' ? 'Seats available' : 'Seats sought'} id="seats" error={errors.seats}><input id="seats" inputMode="numeric" className="field" value={f.seats} onChange={(e) => set('seats', e.target.value)} data-testid="input-seats" /></Field>
        <Field label="Budget per seat (INR)" id="budget" error={errors.budget}><input id="budget" inputMode="decimal" className="field" value={f.budget} onChange={(e) => set('budget', e.target.value)} data-testid="input-budget" /></Field>
      </div>
      <Field label="Linked event (optional)" id="eventKey">
        <select id="eventKey" className="field" value={f.eventKey} disabled={eventLocked} onChange={(e) => set('eventKey', e.target.value)} data-testid="select-event">
          <option value="">No event</option>
          {showCurrent && <option value={currentEvent.key}>{currentEvent.label}</option>}
          {events.map((e) => <option key={e.key} value={e.key}>{e.title}{e.date ? ` / ${fmtEventDate(e.date)}` : ''}{e.kind === 'external' ? ' / external' : ''}</option>)}
        </select>
        {eventLocked && <span className="block text-[12.5px] text-[#52524e] mt-1.5">Event is locked while teams are linked. Leaders must unlink first.</span>}
      </Field>
      {extra}
      {serverError && <div className="border-l-4 border-[#d9232e] bg-[#fbeeee] px-4 py-3 text-[14px] text-[#8e1219]" data-testid="text-form-error">{serverError}</div>}
      <div className="flex flex-wrap gap-3">
        <button type="submit" className="btn btn-signal" disabled={submitting} data-testid="button-submit-route">{submitting ? 'Saving...' : submitLabel}</button>
        <button type="button" className="btn btn-line" onClick={onCancel} data-testid="button-cancel-route">Cancel</button>
      </div>
    </form>
  );
}
