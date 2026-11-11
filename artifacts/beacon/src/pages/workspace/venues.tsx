import { useMemo, useState } from 'react';
import { Link } from 'wouter';
import { useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, Archive, Check, FlaskConical, Pencil, RotateCcw, Search, Trash2, X } from 'lucide-react';
import {
  useListVenues, getListVenuesQueryKey, useAddVenues, useUpdateVenue, useListVenueConflicts, getListVenueConflictsQueryKey,
  useGetSampleStatus, getGetSampleStatusQueryKey, useCreateSamples, useRemoveSamples,
} from '@workspace/api-client-react';
import type { Member, Venue } from '@workspace/api-client-react';
import { PageHead } from '@/components/workspace-shell';
import { ErrorPanel, SkeletonRows } from '@/components/brand';
import { EmptyBlock } from '@/components/events';
import { ConfirmAction } from '@/components/community/confirm';
import { VenueGenerator } from '@/components/venues/venue-generator';
import { useToast } from '@/hooks/use-toast';
import { errMessage, pad } from '@/lib/beacon';
import { fmtEventDate, useTitle } from '@/lib/events';
import { invalidateVenues } from '@/lib/venues';

type Filter = 'active' | 'retired' | 'all';

function VenueRow({ v, admin }: { v: Venue; admin: boolean }) {
  const qc = useQueryClient();
  const { toast } = useToast();
  const update = useUpdateVenue();
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(v.name);
  const [error, setError] = useState<string | null>(null);
  const save = (data: { name: string; active: boolean }, done?: string) => {
    setError(null);
    update.mutate({ id: v.id, data }, {
      onSuccess: () => { invalidateVenues(qc); setEditing(false); if (done) toast({ title: done, description: data.name }); },
      onError: (e) => setError(errMessage(e, 'Could not update the venue.')),
    });
  };
  const n = name.trim();
  return (
    <li className={`grid grid-cols-1 md:grid-cols-12 gap-3 px-5 md:px-10 py-3 border-b border-[#d8d6d0] items-center ${v.active ? 'bg-white' : 'bg-[#f6f5f0]'}`} data-testid={`row-venue-${v.id}`}>
      <div className="md:col-span-7 min-w-0">
        {editing ? (
          <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (n.length >= 2 && n.length <= 120) save({ name: n, active: v.active }, 'Venue renamed'); else setError('Name must be 2 to 120 characters.'); }}>
            <input className="field h-10" value={name} maxLength={120} autoFocus onChange={(e) => setName(e.target.value)} aria-label={`Rename ${v.name}`} data-testid={`input-rename-venue-${v.id}`} />
            <button type="submit" className="btn btn-ink btn-sm h-10 shrink-0" disabled={update.isPending} aria-label="Save name" data-testid={`button-save-venue-${v.id}`}><Check size={13} /></button>
            <button type="button" className="btn btn-line btn-sm h-10 shrink-0" onClick={() => { setEditing(false); setName(v.name); setError(null); }} aria-label="Cancel rename"><X size={13} /></button>
          </form>
        ) : (
          <div className="flex items-center gap-3 min-w-0">
            <span className={`mono text-[10px] tracking-[0.08em] px-2 py-0.5 shrink-0 ${v.active ? 'bg-[#008a4b] text-white' : 'bg-[#111] text-[#f6f5f0]'}`}>{v.active ? 'ACTIVE' : 'RETIRED'}</span>
            <span className={`text-[15px] font-semibold truncate ${v.active ? '' : 'text-[#52524e]'}`} data-testid={`text-venue-name-${v.id}`}>{v.name}</span>
          </div>
        )}
        {error && <p className="text-[13px] text-[#d9232e] mt-1" role="alert">{error}</p>}
      </div>
      {admin && <div className="md:col-span-5 flex flex-wrap md:justify-end gap-2">
        {!editing && <button className="btn btn-line btn-sm" onClick={() => setEditing(true)} data-testid={`button-rename-venue-${v.id}`}><Pencil size={12} /> Rename</button>}
        {v.active
          ? <button className="btn btn-line btn-sm" disabled={update.isPending} onClick={() => save({ name: v.name, active: false }, 'Venue retired')} data-testid={`button-retire-venue-${v.id}`}><Archive size={12} /> Retire</button>
          : <button className="btn btn-ink btn-sm" disabled={update.isPending} onClick={() => save({ name: v.name, active: true }, 'Venue restored')} data-testid={`button-restore-venue-${v.id}`}><RotateCcw size={12} /> Restore</button>}
      </div>}
    </li>
  );
}

function Conflicts() {
  const q = useListVenueConflicts({ query: { queryKey: getListVenueConflictsQueryKey(), refetchInterval: 30000 } });
  const rows = q.data ?? [];
  return (
    <section className="border-b border-[#d8d6d0]" data-testid="section-venue-conflicts">
      <div className="px-5 md:px-10 py-4 border-b border-[#d8d6d0] flex items-center gap-3"><span className="mono text-[11px] text-[#ff3b00]">C</span><span className="eyebrow">Existing booking overlaps</span><span className="mono text-[11px] ml-auto">{pad(rows.length)}</span></div>
      {q.isLoading ? <SkeletonRows rows={2} /> : q.error ? <div className="p-5 md:px-10"><ErrorPanel message={errMessage(q.error, 'Conflicts could not be loaded.')} onRetry={() => q.refetch()} /></div>
        : rows.length === 0 ? <p className="px-5 md:px-10 py-6 text-[14px] text-[#52524e]" data-testid="text-no-conflicts">No overlapping pending or approved bookings. New submissions are checked by the server before they are saved.</p>
        : (
          <>
            <p className="px-5 md:px-10 py-3 text-[13.5px] text-[#3a3a37] bg-[#fdf6e3] border-b border-[#d8d6d0]">These overlaps pre-date venue checks. They are reported only; nothing is changed automatically. Ask an organiser to revise one of them.</p>
            <ul>
              {rows.map((c, i) => (
                <li key={`${c.eventId}-${c.otherEventId}-${i}`} className="grid grid-cols-1 md:grid-cols-12 gap-2 px-5 md:px-10 py-4 border-b border-[#d8d6d0] bg-white" data-testid={`row-conflict-${c.eventId}-${c.otherEventId}`}>
                  <div className="md:col-span-4 mono text-[12px]"><AlertTriangle size={12} className="inline mr-1 text-[#d9232e]" />{c.venue.toUpperCase()}<div className="text-[#52524e] mt-1">{fmtEventDate(c.date)} / {c.startTime}–{c.endTime} IST</div></div>
                  <div className="md:col-span-8 text-[14.5px]">
                    <Link href={`/workspace/events/${c.eventId}`} className="font-semibold underline underline-offset-4 hover:text-[#ff3b00]">{c.eventTitle}</Link>
                    <span className="text-[#52524e]"> overlaps </span>
                    <Link href={`/workspace/events/${c.otherEventId}`} className="font-semibold underline underline-offset-4 hover:text-[#ff3b00]">{c.otherEventTitle}</Link>
                  </div>
                </li>
              ))}
            </ul>
          </>
        )}
    </section>
  );
}

function SampleControls() {
  const qc = useQueryClient();
  const { toast } = useToast();
  const q = useGetSampleStatus({ query: { queryKey: getGetSampleStatusQueryKey() } });
  const create = useCreateSamples();
  const remove = useRemoveSamples();
  const [error, setError] = useState<string | null>(null);
  const done = (title: string) => (s: { message: string }) => {
    qc.setQueryData(getGetSampleStatusQueryKey(), s);
    // Samples touch events, teams, groups, chat, travel and notifications.
    qc.invalidateQueries();
    toast({ title, description: s.message });
  };
  const busy = create.isPending || remove.isPending;
  return (
    <section className="border-b border-[#d8d6d0]" data-testid="section-samples">
      <div className="px-5 md:px-10 py-4 border-b border-[#d8d6d0] flex items-center gap-3"><span className="mono text-[11px] text-[#ff3b00]">D</span><span className="eyebrow flex items-center gap-2"><FlaskConical size={12} /> Development samples</span></div>
      <div className="px-5 md:px-10 py-5 bg-white">
        {q.isLoading ? <div className="h-16 skeleton-bar" /> : q.error ? <ErrorPanel message={errMessage(q.error, 'Sample status unavailable.')} onRetry={() => q.refetch()} />
          : q.data && (
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="max-w-[62ch]">
                <div className="flex items-center gap-2">
                  <span className={`mono text-[10px] tracking-[0.08em] px-2 py-0.5 ${!q.data.available ? 'bg-[#111] text-[#f6f5f0]' : q.data.installed ? 'bg-[#e5a000] text-[#111]' : 'bg-[#008a4b] text-white'}`} data-testid="status-samples">{!q.data.available ? 'UNAVAILABLE' : q.data.installed ? 'SAMPLES INSTALLED' : 'NOT INSTALLED'}</span>
                </div>
                <p className="text-[14px] text-[#3a3a37] mt-2" data-testid="text-sample-message">{q.data.message}</p>
                <p className="mono text-[10.5px] text-[#52524e] mt-2">DEVELOPMENT ONLY. CLEARLY MARKED. REMOVAL DELETES SAMPLE RECORDS ONLY AND NEVER CREATES SIGN-IN ACCOUNTS.</p>
              </div>
              {q.data.available && (
                <div className="flex flex-wrap gap-2 shrink-0">
                  <button className="btn btn-ink btn-sm" disabled={busy} onClick={() => { setError(null); create.mutate(undefined, { onSuccess: done(q.data?.installed ? 'Samples refreshed' : 'Samples installed'), onError: (e) => setError(errMessage(e, 'Could not install samples.')) }); }} data-testid="button-install-samples">
                    <FlaskConical size={13} /> {create.isPending ? 'Installing' : q.data.installed ? 'Refresh samples' : 'Install samples'}
                  </button>
                  {q.data.installed && <ConfirmAction label="Remove samples" confirmLabel="Remove" prompt="REMOVE ALL SAMPLE RECORDS?" icon={<Trash2 size={13} />} pending={busy}
                    onConfirm={() => { setError(null); remove.mutate(undefined, { onSuccess: done('Samples removed'), onError: (e) => setError(errMessage(e, 'Could not remove samples.')) }); }} testId="button-remove-samples" />}
                </div>
              )}
            </div>
          )}
        {error && <p className="mt-3 text-[14px] text-[#d9232e]" role="alert" data-testid="text-sample-error">{error}</p>}
      </div>
    </section>
  );
}

export default function Venues({ me }: { me: Member }) {
  useTitle('Venues');
  const admin = me.role === 'admin';
  const qc = useQueryClient();
  const { toast } = useToast();
  const q = useListVenues({ query: { queryKey: getListVenuesQueryKey() } });
  const add = useAddVenues();
  const [queue, setQueue] = useState<string[]>([]);
  const [adding, setAdding] = useState(false);
  const [addErr, setAddErr] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>('active');
  const [search, setSearch] = useState('');
  const venues = useMemo(() => [...(q.data ?? [])].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })), [q.data]);
  const activeCount = venues.filter((v) => v.active).length;
  const term = search.trim().toLowerCase();
  const shown = venues.filter((v) => (filter === 'all' || (filter === 'active' ? v.active : !v.active)) && (!term || v.name.toLowerCase().includes(term)));

  const submit = () => {
    if (!queue.length) return;
    setAddErr(null);
    add.mutate({ data: { names: queue } }, {
      onSuccess: (rows) => { invalidateVenues(qc); setQueue([]); setAdding(false); toast({ title: `${rows.length} venue${rows.length === 1 ? '' : 's'} added` }); },
      onError: (e) => setAddErr(errMessage(e, 'Could not add venues. Your queue is kept.')),
    });
  };

  return (
    <>
      <PageHead index="A4" eyebrow="Campus spaces / booking guard" title="Venues">
        <div className="flex flex-col gap-3 md:items-end">
          <div className="mono text-[12px]" data-testid="text-venue-counts"><span className="text-[#ff3b00]">{pad(activeCount)}</span> ACTIVE / {pad(venues.length - activeCount)} RETIRED</div>
          {admin ? <button className="btn btn-signal btn-sm" onClick={() => setAdding((v) => !v)} aria-expanded={adding} data-testid="button-toggle-add-venues">{adding ? 'Close' : 'Add venues'}</button>
            : <span className="mono text-[10.5px] tracking-[0.08em] text-[#52524e]" data-testid="text-venues-readonly">READ ONLY / ADMINS MANAGE VENUES</span>}
        </div>
      </PageHead>
      <div className="px-5 md:px-10 py-3 border-b border-[#d8d6d0] bg-white text-[13.5px] text-[#52524e]">
        Organisers pick from active venues. The server blocks overlapping pending or approved events at the same venue on the same IST date. Retiring keeps past events intact; it only hides the venue from new submissions.
      </div>
      {admin && adding && (
        <section className="px-5 md:px-10 py-6 border-b border-[#111] bg-[#f6f5f0] snap-in" data-testid="section-add-venues">
          <div className="flex items-center gap-3 mb-4"><span className="mono text-[11px] text-[#ff3b00]">A</span><span className="eyebrow">Add venues</span></div>
          <VenueGenerator value={queue} onChange={setQueue} existing={venues.map((v) => v.name)} />
          {addErr && <p className="mt-3 text-[14px] text-[#d9232e] border-l-4 border-[#d9232e] bg-[#fbeeee] px-4 py-3" role="alert" data-testid="text-add-venues-error">{addErr}</p>}
          <div className="mt-4 flex flex-wrap gap-3">
            <button className="btn btn-signal" disabled={!queue.length || add.isPending} onClick={submit} data-testid="button-save-venues">{add.isPending ? 'Saving' : `Save ${queue.length} venue${queue.length === 1 ? '' : 's'}`}</button>
            <button className="btn btn-line" onClick={() => { setAdding(false); setQueue([]); }} disabled={add.isPending} data-testid="button-cancel-venues">Cancel</button>
          </div>
        </section>
      )}
      <section className="border-b border-[#d8d6d0]">
        <div className="px-5 md:px-10 py-4 border-b border-[#d8d6d0] flex flex-col md:flex-row md:items-center gap-3">
          <div className="flex items-center gap-3"><span className="mono text-[11px] text-[#ff3b00]">B</span><span className="eyebrow">Venue register</span></div>
          <div role="tablist" aria-label="Venue filter" className="flex border border-[#111] md:ml-6 self-start">
            {(['active', 'retired', 'all'] as const).map((f) => (
              <button key={f} role="tab" aria-selected={filter === f} onClick={() => setFilter(f)} className={`h-9 px-3 mono text-[11px] uppercase tracking-[0.06em] snap ${filter === f ? 'bg-[#111] text-[#f6f5f0]' : 'hover:bg-[#ebe9e2]'}`} data-testid={`tab-venues-${f}`}>{f}</button>
            ))}
          </div>
          <div className="relative md:ml-auto md:w-72">
            <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#52524e]" aria-hidden />
            <input className="field field-search h-10" type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search venues" aria-label="Search venues" data-testid="input-search-venues" />
          </div>
        </div>
        {q.isLoading ? <SkeletonRows rows={5} /> : q.error ? <div className="p-5 md:p-10"><ErrorPanel message={errMessage(q.error, 'Venues could not be loaded.')} onRetry={() => q.refetch()} /></div>
          : venues.length === 0 ? (
            <div className="p-5 md:p-10"><EmptyBlock code="VENUES / 00" title="No venues yet." body={admin ? 'Organisers cannot submit events until at least one active venue exists. Generate block rooms and add named spaces.' : 'Organisers cannot submit events until an admin adds at least one active venue. Ask an admin to set them up.'}>
              {admin && <button className="btn btn-signal btn-sm" onClick={() => setAdding(true)} data-testid="button-empty-add-venues">Set up venues</button>}
            </EmptyBlock></div>
          ) : shown.length === 0 ? <p className="px-5 md:px-10 py-6 text-[14px] text-[#52524e]">No {filter === 'all' ? '' : filter} venues match{term ? ` "${search.trim()}"` : ''}.</p>
          : <ul data-testid="list-venues">{shown.map((v) => <VenueRow key={`${v.id}-${v.name}-${v.active}`} v={v} admin={admin} />)}</ul>}
      </section>
      <Conflicts />
      {admin && <SampleControls />}
    </>
  );
}
