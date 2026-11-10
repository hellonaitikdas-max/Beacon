import { useState } from 'react';
import { useListReviewEvents, getListReviewEventsQueryKey } from '@workspace/api-client-react';
import type { CampusEvent, EventReviewInputDecision, ListReviewEventsStatus } from '@workspace/api-client-react';
import { PageHead } from '@/components/workspace-shell';
import { ErrorPanel } from '@/components/brand';
import { EmptyBlock, EventRow, ListSkeleton, StatusTag } from '@/components/events';
import { ReviewDialog } from '@/components/review-dialog';
import { errMessage, pad } from '@/lib/beacon';
import { STATUS_LABEL, fmtTimestampIST, useTitle } from '@/lib/events';

const FILTERS: ListReviewEventsStatus[] = ['pending', 'changes_requested', 'rejected', 'approved', 'all'];

export function ReviewActions({ e, onPick }: { e: CampusEvent; onPick: (d: EventReviewInputDecision) => void }) {
  if (e.status !== 'pending') return <StatusTag status={e.status} />;
  return (
    <div className="flex flex-wrap gap-2">
      <button className="btn btn-ink btn-sm" onClick={() => onPick('approved')} data-testid={`button-approve-${e.id}`}>Approve</button>
      <button className="btn btn-line btn-sm" onClick={() => onPick('changes_requested')} data-testid={`button-changes-${e.id}`}>Request changes</button>
      <button className="btn btn-danger btn-sm" onClick={() => onPick('rejected')} data-testid={`button-reject-${e.id}`}>Reject</button>
    </div>
  );
}

export default function Review() {
  useTitle('Faculty review');
  const [status, setStatus] = useState<ListReviewEventsStatus>('pending');
  const [target, setTarget] = useState<{ e: CampusEvent; d: EventReviewInputDecision } | null>(null);
  const params = { status };
  const { data, isLoading, error, refetch } = useListReviewEvents(params, {
    query: { queryKey: getListReviewEventsQueryKey(params), refetchInterval: 15000 },
  });

  return (
    <>
      <PageHead index="04" eyebrow="Faculty desk" title="Review queue">
        <span className="mono text-[11px] text-[#52524e] tracking-[0.08em]" data-testid="text-review-count">{data ? `${pad(data.length)} IN VIEW` : ' '}</span>
      </PageHead>
      <div className="flex overflow-x-auto border-b border-[#d8d6d0] bg-white" role="tablist" aria-label="Filter by status">
        {FILTERS.map((s) => (
          <button key={s} role="tab" aria-selected={status === s} onClick={() => setStatus(s)}
            className={`shrink-0 h-12 px-5 border-r border-[#d8d6d0] mono text-[11px] tracking-[0.08em] uppercase snap ${status === s ? 'bg-[#111] text-white' : 'hover:bg-[#f6f5f0]'}`}
            data-testid={`tab-review-${s}`}>{s === 'all' ? 'All' : STATUS_LABEL[s]}</button>
        ))}
      </div>
      <div className="px-5 md:px-10 py-8 space-y-6">
        {error && <ErrorPanel message={errMessage(error, 'Could not load the review queue.')} onRetry={() => refetch()} />}
        {isLoading && <ListSkeleton rows={3} />}
        {data && data.length === 0 && (
          <EmptyBlock code={status === 'pending' ? 'QUEUE CLEAR' : 'NONE'} title={status === 'pending' ? 'Nothing waiting for a decision.' : 'No events in this status.'}
            body={status === 'pending' ? 'New submissions and organiser revisions land here. The queue refreshes every 15 seconds.' : 'Try another status filter.'} />
        )}
        {data && data.length > 0 && (
          <div className="border-x border-t border-[#d8d6d0]">
            {data.map((e) => (
              <div key={e.id}>
                <EventRow e={e} right={<ReviewActions e={e} onPick={(d) => setTarget({ e, d })} />} />
                <div className="border-b border-[#d8d6d0] bg-[#f6f5f0] px-5 md:pl-[120px] py-2.5 mono text-[11px] text-[#52524e] flex flex-wrap gap-x-5 gap-y-1">
                  <span>DEADLINE {fmtTimestampIST(e.registrationDeadline)}</span>
                  <span>{e.participationType === 'team' ? `TEAM / MAX ${e.maxTeamSize}` : 'INDIVIDUAL'}</span>
                  <span>UPDATED {fmtTimestampIST(e.updatedAt)}</span>
                  {e.adminFeedback && <span className="text-[#111] normal-case font-sans text-[13px] w-full">Last note: {e.adminFeedback}</span>}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
      <ReviewDialog event={target?.e ?? null} decision={target?.d ?? null} onClose={() => setTarget(null)} />
    </>
  );
}
