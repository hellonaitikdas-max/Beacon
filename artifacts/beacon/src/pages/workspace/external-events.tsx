import { useMemo, useState } from 'react';
import { AlertTriangle, ArrowRight, CalendarDays, ChevronDown, MapPin, Plus, Search } from 'lucide-react';
import { useListExternalBoard, getListExternalBoardQueryKey } from '@workspace/api-client-react';
import type { ExternalBoardEvent, Member } from '@workspace/api-client-react';
import { PageHead } from '@/components/workspace-shell';
import { ErrorPanel, SkeletonRows } from '@/components/brand';
import { EmptyBlock } from '@/components/events';
import { ExternalBadge, FormError, SafeLink, TeamRow } from '@/components/teams/team-bits';
import { CreateTeamForm } from '@/components/teams/create-team-form';
import { errMessage, pad } from '@/lib/beacon';
import { dateParts, todayIST, useTitle } from '@/lib/events';
import { EMPTY_EXTERNAL, validateExternal, type ExternalDraft } from '@/lib/teams';

function toDraft(e: ExternalBoardEvent): ExternalDraft {
  return { eventName: e.eventName, eventDate: e.eventDate, externalLink: e.externalLink, description: e.description ?? '', location: e.location ?? '' };
}
function canonical(url: string) {
  try { const u = new URL(url.trim()); return `${u.host.toLowerCase().replace(/^www\./, '')}${u.pathname.replace(/\/+$/, '')}${u.search}`; } catch { return url.trim().toLowerCase(); }
}

function DetailsStep({ board, onNext, onCancel, initial }: { board: ExternalBoardEvent[]; onNext: (d: ExternalDraft) => void; onCancel: () => void; initial: ExternalDraft }) {
  const [mode, setMode] = useState<'existing' | 'new'>(board.length ? 'existing' : 'new');
  const [pick, setPick] = useState<string>('');
  const [search, setSearch] = useState('');
  const [d, setD] = useState<ExternalDraft>(initial);
  const [error, setError] = useState<string | null>(null);
  const term = search.trim().toLowerCase();
  const options = board.filter((b) => !term || b.eventName.toLowerCase().includes(term) || (b.location ?? '').toLowerCase().includes(term));
  const match = d.externalLink.trim().length > 8 ? board.find((b) => canonical(b.externalLink) === canonical(d.externalLink)) : undefined;
  const set = (k: keyof ExternalDraft) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setD({ ...d, [k]: e.target.value });
  const next = () => {
    setError(null);
    if (mode === 'existing') {
      const b = board.find((x) => x.key === pick);
      if (!b) return setError('Select an event from the board, or switch to a new event.');
      const v = validateExternal(toDraft(b));
      if (v) return setError(`This listing is missing details (${v}) Add it as a new event with full details instead.`);
      return onNext(toDraft(b));
    }
    const v = validateExternal(d);
    if (v) return setError(v);
    onNext(d);
  };
  return (
    <div className="border-b border-[#111] bg-white snap-in" data-testid="panel-external-details">
      <div className="px-5 md:px-10 py-3 bg-[#111] text-[#f6f5f0] flex flex-wrap items-center justify-between gap-2">
        <span className="mono text-[11px] tracking-[0.1em]">STEP 1 / WHICH EVENT?</span><ExternalBadge />
      </div>
      <div className="px-5 md:px-10 pt-5">
        <div role="tablist" className="inline-flex border border-[#111]">
          {(['existing', 'new'] as const).map((m) => (
            <button key={m} role="tab" aria-selected={mode === m} disabled={m === 'existing' && !board.length} onClick={() => { setMode(m); setError(null); }}
              className={`h-10 px-4 mono text-[11px] uppercase tracking-[0.06em] snap disabled:opacity-40 ${mode === m ? 'bg-[#111] text-[#f6f5f0]' : 'hover:bg-[#ebe9e2]'}`} data-testid={`tab-external-${m}`}>
              {m === 'existing' ? `Already on board (${board.length})` : 'New event'}
            </button>
          ))}
        </div>
      </div>
      <div className="px-5 md:px-10 py-5">
        {mode === 'existing' ? (
          <>
            <div className="relative max-w-md">
              <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#52524e]" aria-hidden />
              <input className="field field-search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search events" aria-label="Search board events" data-testid="input-search-board-pick" />
            </div>
            <div className="mt-3 border border-[#d8d6d0] max-h-72 overflow-y-auto" role="radiogroup">
              {options.length === 0 ? <p className="px-4 py-3 text-[14px] text-[#52524e]">No events match.</p> : options.map((b) => (
                <label key={b.key} className={`flex items-start gap-3 px-4 py-3 border-b last:border-b-0 border-[#d8d6d0] cursor-pointer snap ${pick === b.key ? 'bg-[#111] text-[#f6f5f0]' : 'hover:bg-[#f6f5f0]'}`} data-testid={`option-board-event-${b.key}`}>
                  <input type="radio" name="board-event" className="mt-1 accent-[#ff3b00]" checked={pick === b.key} onChange={() => setPick(b.key)} />
                  <span className="min-w-0"><span className="font-semibold break-words">{b.eventName}</span>
                    <span className="block mono text-[11px] opacity-75 mt-0.5">{b.eventDate} / {(b.location || 'LOCATION NOT GIVEN').toUpperCase()} / {pad(b.teams.length)} TEAMS</span></span>
                </label>
              ))}
            </div>
          </>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
            <div className="md:col-span-8"><label htmlFor="xe-name" className="eyebrow block mb-2">Event name</label>
              <input id="xe-name" className="field" maxLength={200} value={d.eventName} onChange={set('eventName')} placeholder="Smart India Hackathon 2025 Grand Finale" data-testid="input-external-name" /></div>
            <div className="md:col-span-4"><label htmlFor="xe-date" className="eyebrow block mb-2">Date</label>
              <input id="xe-date" type="date" className="field mono" min={todayIST()} value={d.eventDate} onChange={set('eventDate')} data-testid="input-external-date" /></div>
            <div className="md:col-span-5"><label htmlFor="xe-loc" className="eyebrow block mb-2">Location / destination</label>
              <input id="xe-loc" className="field" maxLength={300} value={d.location} onChange={set('location')} placeholder="IIT Bombay, Powai" data-testid="input-external-location" /></div>
            <div className="md:col-span-7"><label htmlFor="xe-link" className="eyebrow block mb-2">Official link</label>
              <input id="xe-link" className="field mono text-[13px]" maxLength={2000} value={d.externalLink} onChange={set('externalLink')} placeholder="https://" data-testid="input-external-link" /></div>
            <div className="md:col-span-12"><label htmlFor="xe-desc" className="eyebrow block mb-2">Description</label>
              <textarea id="xe-desc" className="field" rows={3} maxLength={5000} value={d.description} onChange={set('description')} placeholder="Format, tracks, eligibility, prizes." data-testid="input-external-description" /></div>
            {match && (
              <div className="md:col-span-12 border border-[#e5a000] bg-[#fdf6e3] p-4 flex flex-col md:flex-row md:items-center gap-3 justify-between" data-testid="panel-link-match">
                <p className="text-[14px]"><b>{match.eventName}</b> ({match.eventDate}) already uses this official link. Teams with the same link are grouped together; different dates or details will be rejected as a different edition.</p>
                <button type="button" className="btn btn-ink btn-sm shrink-0" onClick={() => { setMode('existing'); setPick(match.key); }} data-testid="button-use-existing-match">Use that event</button>
              </div>
            )}
          </div>
        )}
        <div className="mt-4"><FormError msg={error} /></div>
        <div className="mt-4 flex flex-wrap gap-3">
          <button className="btn btn-signal" onClick={next} data-testid="button-external-next">Continue to team <ArrowRight size={14} /></button>
          <button className="btn btn-line" onClick={onCancel} data-testid="button-cancel-external">Cancel</button>
        </div>
      </div>
    </div>
  );
}

function BoardCard({ b, me, onAddTeam }: { b: ExternalBoardEvent; me: Member; onAddTeam: () => void }) {
  const mine = b.teams.some((t) => t.leaderId === me.id || t.roster.some((r) => r.memberId === me.id));
  const [open, setOpen] = useState(mine || b.teams.length <= 2);
  const d = dateParts(b.eventDate);
  const past = b.eventDate < todayIST();
  return (
    <article className="border-b border-[#d8d6d0] bg-white" data-testid={`card-board-event-${b.key}`}>
      <div className="grid grid-cols-[72px_1fr] md:grid-cols-[110px_1fr_auto]">
        <div className={`flex flex-col items-center justify-center py-5 border-r border-[#d8d6d0] ${past ? 'opacity-60' : ''}`}>
          <span className="mono text-[10px] tracking-[0.1em] text-[#ff3b00]">{d.dow}</span>
          <span className="mono text-[30px] md:text-[40px] font-bold leading-none tracking-[-0.05em]">{d.day}</span>
          <span className="mono text-[10px] tracking-[0.1em]">{d.month} {d.year}</span>
        </div>
        <div className="p-4 md:px-6 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <ExternalBadge />
            {past && <span className="mono text-[10px] tracking-[0.08em] px-2 py-1 bg-[#111] text-[#f6f5f0]">PAST</span>}
            {mine && <span className="mono text-[10px] tracking-[0.08em] px-2 py-1 border border-[#111]">YOUR TEAM</span>}
          </div>
          <h2 className="text-[22px] md:text-[26px] font-extrabold tracking-[-0.03em] leading-tight mt-2 break-words" data-testid={`text-board-name-${b.key}`}>{b.eventName}</h2>
          <div className="flex flex-wrap gap-x-4 gap-y-1 mt-1.5 text-[13.5px] text-[#52524e]">
            <span className="inline-flex items-center gap-1"><MapPin size={13} /> {b.location || 'Location not given'}</span>
            <span className="inline-flex items-center gap-1"><CalendarDays size={13} /> {b.eventDate}</span>
          </div>
          {b.description ? <p className="text-[14.5px] text-[#3a3a37] mt-2 whitespace-pre-line break-words line-clamp-4">{b.description}</p>
            : <p className="text-[13.5px] text-[#9a9890] mt-2">No description was given by older listings.</p>}
          <div className="mt-2"><SafeLink url={b.externalLink} /></div>
          {b.hasConflictingDetails && (
            <div className="mt-3 border-l-4 border-[#e5a000] bg-[#fdf6e3] px-3 py-2 text-[13px] flex gap-2" data-testid={`text-board-conflict-${b.key}`}>
              <AlertTriangle size={14} className="shrink-0 mt-0.5" /> Teams under this link list different dates or details. Check the official page before travelling; leaders should update their listing to the correct edition.
            </div>
          )}
        </div>
        <div className="col-span-2 md:col-span-1 flex md:flex-col items-center md:items-end justify-between gap-2 px-4 pb-4 md:p-5 md:border-l border-[#d8d6d0]">
          <span className="mono text-[12px]"><span className="text-[#ff3b00]">{pad(b.teams.length)}</span> TEAMS</span>
          <div className="flex gap-2">
            {b.teams.length > 0 && <button className="btn btn-line btn-sm" onClick={() => setOpen((v) => !v)} aria-expanded={open} data-testid={`button-toggle-teams-${b.key}`}><ChevronDown size={13} className={open ? 'rotate-180' : ''} /> {open ? 'Hide' : 'Teams'}</button>}
            {!past && <button className="btn btn-signal btn-sm" onClick={onAddTeam} data-testid={`button-add-team-${b.key}`}><Plus size={13} /> Add team</button>}
          </div>
        </div>
      </div>
      {open && b.teams.length > 0 && <div className="border-t border-[#d8d6d0] bg-[#f6f5f0]">{b.teams.map((t) => <TeamRow key={t.id} t={t} meId={me.id} />)}</div>}
    </article>
  );
}

export default function ExternalEvents({ me }: { me: Member }) {
  useTitle('External events');
  const q = useListExternalBoard({ query: { queryKey: getListExternalBoardQueryKey(), refetchInterval: 15000 } });
  const [step, setStep] = useState<'closed' | 'details' | 'team'>('closed');
  const [draft, setDraft] = useState<ExternalDraft>(EMPTY_EXTERNAL);
  const [search, setSearch] = useState('');
  const [view, setView] = useState<'upcoming' | 'mine' | 'past'>('upcoming');
  const board = useMemo(() => [...(q.data ?? [])].sort((a, b) => a.eventDate.localeCompare(b.eventDate)), [q.data]);
  const today = todayIST();
  const upcoming = board.filter((b) => b.eventDate >= today);
  const term = search.trim().toLowerCase();
  const shown = board.filter((b) => {
    if (view === 'upcoming' && b.eventDate < today) return false;
    if (view === 'past' && b.eventDate >= today) return false;
    if (view === 'mine' && !b.teams.some((t) => t.leaderId === me.id || t.roster.some((r) => r.memberId === me.id))) return false;
    return !term || b.eventName.toLowerCase().includes(term) || (b.location ?? '').toLowerCase().includes(term) || b.teams.some((t) => t.name.toLowerCase().includes(term));
  });
  const startNew = () => { setDraft(EMPTY_EXTERNAL); setStep(step === 'closed' ? 'details' : 'closed'); };
  const addTo = (b: ExternalBoardEvent) => { setDraft(toDraft(b)); setStep(validateExternal(toDraft(b)) ? 'details' : 'team'); window.scrollTo({ top: 0, behavior: 'smooth' }); };

  return (
    <>
      <PageHead index="C1" eyebrow="Outside hackathons + competitions" title="External events board">
        <button className="btn btn-ink btn-sm" onClick={startNew} aria-expanded={step !== 'closed'} data-testid="button-toggle-create-external"><Plus size={14} /> {step === 'closed' ? 'Post a team' : 'Close'}</button>
      </PageHead>
      <div className="bg-[#d9232e] text-white px-5 md:px-10 py-4 flex flex-col md:flex-row md:items-center gap-3 border-b border-[#111]">
        <ExternalBadge large />
        <p className="text-[14px]">Listings are posted by students, bypass the faculty review queue and are not verified by your institution. Check the official link before committing.</p>
      </div>
      {step === 'details' && <DetailsStep key={draft.externalLink || 'new'} board={upcoming} initial={draft} onCancel={() => setStep('closed')} onNext={(d) => { setDraft(d); setStep('team'); }} />}
      {step === 'team' && <CreateTeamForm kind="external" external={draft} onEditDetails={() => setStep('details')} onClose={() => setStep('closed')} />}
      <div className="flex flex-col md:flex-row md:items-center gap-3 border-b border-[#d8d6d0] px-5 md:px-10 py-4">
        <div role="tablist" aria-label="Board views" className="flex overflow-x-auto border border-[#111] self-start">
          {([['upcoming', 'Upcoming'], ['mine', 'My teams'], ['past', 'Past']] as const).map(([id, label]) => (
            <button key={id} role="tab" aria-selected={view === id} onClick={() => setView(id)} className={`shrink-0 h-10 px-4 mono text-[11px] tracking-[0.06em] uppercase snap ${view === id ? 'bg-[#111] text-[#f6f5f0]' : 'hover:bg-[#ebe9e2]'}`} data-testid={`tab-board-${id}`}>{label}</button>
          ))}
        </div>
        <div className="relative md:ml-auto md:w-80">
          <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#52524e]" aria-hidden />
          <input className="field field-search" type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search events, places, teams" aria-label="Search board" data-testid="input-search-board" />
        </div>
      </div>
      {q.isLoading ? <SkeletonRows rows={4} /> : q.error ? <div className="p-5 md:p-10"><ErrorPanel message={errMessage(q.error, 'The board could not be loaded.')} onRetry={() => q.refetch()} /></div>
        : shown.length === 0 ? (
          <div className="p-5 md:p-10"><EmptyBlock code={`EXTERNAL / ${view.toUpperCase()} / 00`} title={term ? 'No matches.' : view === 'mine' ? 'You are on no external teams.' : view === 'past' ? 'No past events.' : 'No upcoming external events.'}
            body={term ? `Nothing matches "${search.trim()}".` : 'Going to an outside hackathon? Add the event with its official link, then list your team and the roles you still need.'}>
            {!term && view !== 'past' && <button className="btn btn-ink btn-sm" onClick={() => { setDraft(EMPTY_EXTERNAL); setStep('details'); }} data-testid="button-empty-create-external">Post an event</button>}
          </EmptyBlock></div>
        ) : <div data-testid="list-board-events">{shown.map((b) => <BoardCard key={b.key} b={b} me={me} onAddTeam={() => addTo(b)} />)}</div>}
    </>
  );
}
