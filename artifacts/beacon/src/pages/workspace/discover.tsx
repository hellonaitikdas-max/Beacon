import { useEffect, useMemo, useState } from 'react';
import { Link } from 'wouter';
import { ArrowRight, Search, X } from 'lucide-react';
import { useListEvents, getListEventsQueryKey } from '@workspace/api-client-react';
import type { EventCategory, ListEventsParams, Member } from '@workspace/api-client-react';
import { PageHead } from '@/components/workspace-shell';
import { ErrorPanel } from '@/components/brand';
import { EmptyBlock, EventRow, ListSkeleton } from '@/components/events';
import { errMessage, pad } from '@/lib/beacon';
import { CATEGORIES, CATEGORY_LABEL, canOrganise, fmtEventDate, useTitle } from '@/lib/events';

export default function Discover({ me }: { me: Member }) {
  useTitle('Discover events');
  const [q, setQ] = useState('');
  const [dq, setDq] = useState('');
  const [category, setCategory] = useState<EventCategory | ''>('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');

  useEffect(() => {
    const t = setTimeout(() => setDq(q.trim()), 300);
    return () => clearTimeout(t);
  }, [q]);

  const rangeBad = !!from && !!to && from > to;
  const params = useMemo<ListEventsParams>(() => {
    const p: ListEventsParams = {};
    if (dq) p.q = dq.slice(0, 200);
    if (category) p.category = category;
    if (!rangeBad && from) p.from = from;
    if (!rangeBad && to) p.to = to;
    return p;
  }, [dq, category, from, to, rangeBad]);

  const { data, isLoading, error, refetch, isFetching } = useListEvents(params, {
    query: { queryKey: getListEventsQueryKey(params), refetchInterval: 15000 },
  });
  const filtered = !!(dq || category || from || to);
  const clear = () => { setQ(''); setDq(''); setCategory(''); setFrom(''); setTo(''); };

  const groups = useMemo(() => {
    const m = new Map<string, NonNullable<typeof data>>();
    for (const e of data ?? []) {
      const arr = m.get(e.date) ?? [];
      arr.push(e);
      m.set(e.date, arr);
    }
    return [...m.entries()].sort(([a], [b]) => a.localeCompare(b));
  }, [data]);

  return (
    <>
      <PageHead index="02" eyebrow="Approved timetable" title="Discover">
        <div className="flex items-center gap-3">
          <span className="mono text-[11px] text-[#52524e] tracking-[0.08em]" data-testid="text-result-count">{data ? `${pad(data.length)} LISTED` : ' '}{isFetching && data ? ' / SYNCING' : ''}</span>
          {canOrganise(me.role) && <Link href="/workspace/events/new" className="btn btn-signal btn-sm" data-testid="link-new-event">Submit event <ArrowRight size={14} /></Link>}
        </div>
      </PageHead>
      <div className="border-b border-[#d8d6d0] bg-white px-5 md:px-10 py-5 grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
        <div className="md:col-span-5">
          <label htmlFor="f-q" className="eyebrow block mb-2">Keyword</label>
          <div className="relative">
            <Search size={15} aria-hidden="true" className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[#52524e]" />
            <input id="f-q" className="field field-search" placeholder="Title, venue, organiser" value={q} maxLength={200} onChange={(e) => setQ(e.target.value)} data-testid="input-search" />
          </div>
        </div>
        <div className="md:col-span-3">
          <label htmlFor="f-cat" className="eyebrow block mb-2">Category</label>
          <select id="f-cat" className="field" value={category} onChange={(e) => setCategory(e.target.value as EventCategory | '')} data-testid="select-filter-category">
            <option value="">All categories</option>
            {CATEGORIES.map((c) => <option key={c} value={c}>{CATEGORY_LABEL[c]}</option>)}
          </select>
        </div>
        <div className="md:col-span-2">
          <label htmlFor="f-from" className="eyebrow block mb-2">From</label>
          <input id="f-from" type="date" className="field mono text-[13px]" value={from} onChange={(e) => setFrom(e.target.value)} data-testid="input-from" />
        </div>
        <div className="md:col-span-2">
          <label htmlFor="f-to" className="eyebrow block mb-2">To</label>
          <input id="f-to" type="date" className="field mono text-[13px]" value={to} onChange={(e) => setTo(e.target.value)} data-testid="input-to" />
        </div>
        {(filtered || rangeBad) && (
          <div className="md:col-span-12 flex flex-wrap items-center justify-between gap-3">
            {rangeBad ? <p className="text-[13px] text-[#d9232e]" role="alert">The From date is after the To date. The date range is ignored until fixed.</p> : <span className="mono text-[11px] text-[#52524e]">FILTERS ACTIVE / DATES IN IST</span>}
            <button className="btn btn-line btn-sm" onClick={clear} data-testid="button-clear-filters"><X size={13} /> Clear filters</button>
          </div>
        )}
      </div>
      <div className="px-5 md:px-10 py-8 space-y-8">
        {error && <ErrorPanel message={errMessage(error, 'Could not load the timetable.')} onRetry={() => refetch()} />}
        {isLoading && <ListSkeleton />}
        {data && data.length === 0 && (filtered ? (
          <EmptyBlock code="NO MATCH" title="Nothing on this line." body="No approved events match these filters. Widen the date range or clear the keyword.">
            <button className="btn btn-ink btn-sm" onClick={clear} data-testid="button-empty-clear">Clear filters</button>
          </EmptyBlock>
        ) : (
          <EmptyBlock code="BOARD EMPTY" title="No approved departures yet." body="Events appear here only after faculty approve them. Check back soon, or submit one if you organise on campus.">
            {canOrganise(me.role)
              ? <Link href="/workspace/events/new" className="btn btn-signal btn-sm" data-testid="link-empty-new">Submit event</Link>
              : <Link href="/workspace/profile" className="btn btn-line btn-sm" data-testid="link-empty-organiser">Enable organiser mode</Link>}
          </EmptyBlock>
        ))}
        {groups.map(([date, evs]) => (
          <section key={date} className="snap-in">
            <div className="flex items-center gap-3 mb-0 bg-[#111] text-[#f6f5f0] px-4 h-9 mono text-[11px] tracking-[0.1em]">
              <span className="text-[#ff3b00]">{date}</span><span>{fmtEventDate(date)}</span><span className="ml-auto">{pad(evs.length)}</span>
            </div>
            <div className="border-x border-[#d8d6d0]">
              {evs.map((e) => <EventRow key={e.id} e={e} />)}
            </div>
          </section>
        ))}
      </div>
    </>
  );
}
