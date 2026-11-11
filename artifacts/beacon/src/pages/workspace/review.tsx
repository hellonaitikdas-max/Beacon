import { useState } from 'react';
import { useListReviewEvents, getListReviewEventsQueryKey, useReviewEvent } from '@workspace/api-client-react';
import { useQueryClient } from '@tanstack/react-query';
import type { CampusEvent, EventReviewInputDecision, ListReviewEventsStatus } from '@workspace/api-client-react';
import { PageHead } from '@/components/workspace-shell';
import { ErrorPanel } from '@/components/brand';
import { EmptyBlock, EventRow, ListSkeleton, StatusTag } from '@/components/events';
import { ReviewDialog } from '@/components/review-dialog';
import { errMessage, errStatus, pad } from '@/lib/beacon';
import { STATUS_LABEL, fmtTimestampIST, invalidateEvents, useTitle } from '@/lib/events';
import { useToast } from '@/hooks/use-toast';

const FILTERS: ListReviewEventsStatus[] = ['pending', 'changes_requested', 'rejected', 'approved', 'all'];

export function ReviewActions({ e, onPick }: { e: CampusEvent; onPick: (d: EventReviewInputDecision) => void }) {
  const qc = useQueryClient();
  const { toast } = useToast();
  const approval = useReviewEvent();
  const [error, setError] = useState<string | null>(null);
  if (e.status !== 'pending') return <StatusTag status={e.status} />;
  return (
    <div>
      <div className="flex flex-wrap gap-2" aria-busy={approval.isPending}>
        <button className="btn btn-ink btn-sm" disabled={approval.isPending} onClick={() => {
          setError(null);
          approval.mutate({ id: e.id, data: { decision: 'approved', feedback: '', expectedVersion: e.version } }, {
            onSuccess: () => {
              invalidateEvents(qc, e.id);
              toast({ title: 'Approved', description: e.title });
            },
            onError: (x) => {
              invalidateEvents(qc, e.id);
              const message = errStatus(x) === 409
                ? 'This submission changed. Review the refreshed event before deciding again.'
                : errMessage(x, 'Could not approve this event.');
              setError(message);
              toast({ title: 'Approval not saved', description: message, variant: 'destructive' });
            },
          });
        }} data-testid={`button-approve-${e.id}`}>{approval.isPending ? 'Approving' : 'Approve'}</button>
        <button className="btn btn-line btn-sm" disabled={approval.isPending} onClick={() => onPick('changes_requested')} data-testid={`button-changes-${e.id}`}>Request changes</button>
        <button className="btn btn-danger btn-sm" disabled={approval.isPending} onClick={() => onPick('rejected')} data-testid={`button-reject-${e.id}`}>Reject</button>
      </div>
      {error && <p className="mt-2 text-[13px] text-[#d9232e]" role="alert">{error}</p>}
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
                  <span>{e.participationType === 'team' ? `TEAM / ${e.minTeamSize}–${e.maxTeamSize} INCL. LEADER` : e.participationType === 'volunteer' ? 'VOLUNTEER' : 'INDIVIDUAL'}</span>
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
