import { Link } from 'wouter';
import { useListSavedEvents, getListSavedEventsQueryKey } from '@workspace/api-client-react';
import type { Member } from '@workspace/api-client-react';
import { PageHead } from '@/components/workspace-shell';
import { ErrorPanel } from '@/components/brand';
import { EmptyBlock, EventRow, ListSkeleton } from '@/components/events';
import { errMessage, pad } from '@/lib/beacon';
import { useTitle } from '@/lib/events';

export default function SavedEvents({ me }: { me: Member }) {
  useTitle('Saved events');
  const { data, isLoading, error, refetch, isFetching } = useListSavedEvents({
    query: { queryKey: getListSavedEventsQueryKey(), refetchInterval: 15000, refetchOnMount: 'always' },
  });
  const list = (data ?? []).filter((e) => e.status === 'approved');

  return (
    <>
      <PageHead index="03" eyebrow={`Bookmarks / ${me.name}`} title="Saved events">
        <span className="mono text-[11px] text-[#52524e] tracking-[0.08em]" data-testid="text-saved-count">
          {data ? `${pad(list.length)} SAVED` : ' '}{isFetching && data ? ' / SYNCING' : ''}
        </span>
      </PageHead>
      <div className="px-5 md:px-10 py-8 space-y-6">
        <p className="mono text-[11px] text-[#52524e] tracking-[0.06em] max-w-[80ch]">
          ONLY CURRENTLY APPROVED EVENTS ARE LISTED. IF AN EVENT GOES BACK TO REVIEW, YOUR BOOKMARK IS KEPT AND IT RETURNS HERE ONCE RE-APPROVED.
        </p>
        {error && <ErrorPanel message={errMessage(error, 'Could not load your saved events.')} onRetry={() => refetch()} />}
        {isLoading && <ListSkeleton />}
        {data && list.length === 0 && (
          <EmptyBlock code="NO BOOKMARKS" title="Nothing saved yet." body="Save approved events from Discover or any event page and they will line up here in date order.">
            <Link href="/workspace/discover" className="btn btn-ink btn-sm" data-testid="link-saved-discover">Browse discover</Link>
          </EmptyBlock>
        )}
        {list.length > 0 && (
          <div className="border-x border-t border-[#d8d6d0] snap-in">
            {[...list].sort((a, b) => (a.date + a.startTime).localeCompare(b.date + b.startTime)).map((e) => <EventRow key={e.id} e={e} />)}
          </div>
        )}
      </div>
    </>
  );
}
