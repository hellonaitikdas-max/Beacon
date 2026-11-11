import { Link } from 'wouter';
import { ArrowRight } from 'lucide-react';
import { useListMyRegistrations, getListMyRegistrationsQueryKey } from '@workspace/api-client-react';
import { PageHead } from '@/components/workspace-shell';
import { ErrorPanel } from '@/components/brand';
import { EmptyBlock, ListSkeleton, StatusTag } from '@/components/events';
import { errMessage, pad } from '@/lib/beacon';
import { fmtTimestampIST, useTitle } from '@/lib/events';

export default function MyRegistrations() {
  useTitle('My registrations');
  const { data, isLoading, error, refetch } = useListMyRegistrations({
    query: { queryKey: getListMyRegistrationsQueryKey(), refetchInterval: 15000, refetchOnMount: 'always' },
  });

  return (
    <>
      <PageHead index="04" eyebrow="Your receipts" title="My registrations">
        {data && <div className="mono text-[12px]" data-testid="text-registration-count"><span className="text-[#ff3b00]">{pad(data.length)}</span> RECEIPTS</div>}
      </PageHead>
      <div className="px-5 md:px-10 py-8 space-y-6">
        {error && <ErrorPanel message={errMessage(error, 'Could not load your registrations.')} onRetry={() => refetch()} />}
        {isLoading && <ListSkeleton rows={3} />}
        {data && data.length === 0 && (
          <EmptyBlock code="NO RECEIPTS" title="You have not registered for anything." body="Open an approved event before its deadline and register. Your confirmed receipts collect here.">
            <Link href="/workspace/discover" className="btn btn-signal btn-sm" data-testid="link-empty-discover">Discover events</Link>
          </EmptyBlock>
        )}
        {data && data.length > 0 && (
          <div className="border-x border-t border-[#d8d6d0] bg-white">
            {data.map((r) => {
              const live = r.eventStatus === 'approved';
              return (
                <div key={r.id} className="grid grid-cols-1 md:grid-cols-[140px_1fr_auto] border-b border-[#d8d6d0] accent-bar" data-testid={`row-registration-${r.id}`}>
                  <div className="md:border-r border-[#d8d6d0] px-5 pt-4 md:py-4 mono text-[12px]">
                    <div className="text-[#ff3b00] tracking-[0.1em]">RECEIPT</div>
                    <div className="font-bold text-[18px]">#{String(r.id).padStart(6, '0')}</div>
                  </div>
                  <div className="px-5 py-4 min-w-0">
                    {live
                      ? <Link href={`/workspace/events/${r.eventId}`} className="text-[18px] font-bold tracking-[-0.02em] hover:text-[#ff3b00] snap break-words" data-testid={`link-registration-event-${r.id}`}>{r.eventTitle}</Link>
                      : <span className="text-[18px] font-bold tracking-[-0.02em] break-words">{r.eventTitle}</span>}
                    <div className="mono text-[11px] text-[#52524e] mt-1">REGISTERED {fmtTimestampIST(r.registeredAt)}{r.participationType === 'volunteer' ? ' / VOLUNTEER' : r.teamName ? ` / TEAM ${r.teamName.toUpperCase()} (LEADER ONLY)` : ' / INDIVIDUAL'}</div>
                    {!live && <p className="text-[13.5px] text-[#3a3a37] mt-2">This event is no longer approved, so its page is hidden. Your receipt is kept.</p>}
                  </div>
                  <div className="px-5 pb-4 md:py-4 flex items-center gap-2 md:border-l border-[#d8d6d0]">
                    <StatusTag status={r.eventStatus} />
                    {live && <Link href={`/workspace/events/${r.eventId}`} className="btn btn-line btn-sm" data-testid={`link-open-${r.id}`}>Open <ArrowRight size={12} /></Link>}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </>
  );
}
