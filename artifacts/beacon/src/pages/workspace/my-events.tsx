import { useMemo, useState } from 'react';
import { Link } from 'wouter';
import { ArrowRight } from 'lucide-react';
import { useListMyEvents, getListMyEventsQueryKey } from '@workspace/api-client-react';
import type { EventStatus, Member } from '@workspace/api-client-react';
import { PageHead } from '@/components/workspace-shell';
import { ErrorPanel } from '@/components/brand';
import { EmptyBlock, EventRow, ListSkeleton, StatusTag } from '@/components/events';
import { errMessage, pad } from '@/lib/beacon';
import { STATUS_LABEL, canOrganise, useTitle } from '@/lib/events';

const ORDER: EventStatus[] = ['changes_requested', 'rejected', 'pending', 'approved'];

export default function MyEvents({ me }: { me: Member }) {
  useTitle('My events');
  const [filter, setFilter] = useState<EventStatus | 'all'>('all');
  const { data, isLoading, error, refetch } = useListMyEvents({
    query: { queryKey: getListMyEventsQueryKey(), refetchInterval: 15000 },
  });
  const counts = useMemo(() => {
    const c: Record<EventStatus, number> = { pending: 0, approved: 0, rejected: 0, changes_requested: 0 };
    for (const e of data ?? []) c[e.status] += 1;
    return c;
  }, [data]);
  const list = useMemo(() => {
    const l = (data ?? []).filter((e) => filter === 'all' || e.status === filter);
    return l.sort((a, b) => ORDER.indexOf(a.status) - ORDER.indexOf(b.status) || a.date.localeCompare(b.date));
  }, [data, filter]);
  const organiser = canOrganise(me.role);

  return (
    <>
      <PageHead index="03" eyebrow="Your submissions" title="My events">
        {organiser
          ? <Link href="/workspace/events/new" className="btn btn-signal" data-testid="link-new-event">Submit event <ArrowRight size={14} /></Link>
          : <Link href="/workspace/profile" className="btn btn-line" data-testid="link-enable-organiser">Enable organiser mode <ArrowRight size={14} /></Link>}
      </PageHead>
      <div className="flex overflow-x-auto border-b border-[#d8d6d0] bg-white" role="tablist" aria-label="Filter by status">
        {(['all', ...ORDER] as const).map((s) => (
          <button key={s} role="tab" aria-selected={filter === s} onClick={() => setFilter(s)}
            className={`shrink-0 h-12 px-5 border-r border-[#d8d6d0] flex items-center gap-2 mono text-[11px] tracking-[0.08em] uppercase snap ${filter === s ? 'bg-[#111] text-white' : 'hover:bg-[#f6f5f0]'}`}
            data-testid={`tab-status-${s}`}>
            {s === 'all' ? 'All' : STATUS_LABEL[s]}<span className="text-[#ff3b00]">{pad(s === 'all' ? (data?.length ?? 0) : counts[s])}</span>
          </button>
        ))}
      </div>
      <div className="px-5 md:px-10 py-8 space-y-6">
        {!organiser && (
          <div className="border-l-4 border-[#ff3b00] bg-white px-4 py-3 text-[14px]" data-testid="text-member-note">
            You are in member mode. <Link href="/workspace/profile" className="font-semibold text-[#ff3b00] underline underline-offset-2">Enable organiser mode</Link> to submit or revise events.
          </div>
        )}
        {error && <ErrorPanel message={errMessage(error, 'Could not load your events.')} onRetry={() => refetch()} />}
        {isLoading && <ListSkeleton rows={3} />}
        {data && data.length === 0 && (
          <EmptyBlock code="NO SUBMISSIONS" title="You have not submitted anything." body="Every event goes to faculty review before it reaches the campus timetable. Start with title, time, venue and a deadline.">
            {organiser && <Link href="/workspace/events/new" className="btn btn-signal btn-sm" data-testid="link-empty-new">Submit your first event</Link>}
          </EmptyBlock>
        )}
        {data && data.length > 0 && list.length === 0 && (
          <EmptyBlock code="FILTER" title="Nothing in this status." body="Switch the filter above to see your other submissions." />
        )}
        {list.length > 0 && (
          <div className="border-x border-t border-[#d8d6d0]">
            {list.map((e) => (
              <div key={e.id}>
                <EventRow e={e} href={`/workspace/events/${e.id}/participants`} right={
                  <>
                    <StatusTag status={e.status} />
                    <Link href={`/workspace/events/${e.id}`} className="btn btn-line btn-sm" data-testid={`link-detail-${e.id}`}>Detail</Link>
                    {organiser && <Link href={`/workspace/events/${e.id}/edit`} className="btn btn-line btn-sm" data-testid={`link-edit-${e.id}`}>{e.status === 'pending' ? 'Edit' : 'Revise'}</Link>}
                  </>
                } />
                {e.adminFeedback && e.status !== 'pending' && (
                  <div className="border-b border-[#d8d6d0] bg-[#f6f5f0] px-5 md:pl-[120px] py-3 text-[14px]" data-testid={`text-feedback-${e.id}`}>
                    <span className="mono text-[10.5px] tracking-[0.1em] text-[#52524e] mr-2">FACULTY NOTE</span>{e.adminFeedback}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </>
  );
}
