import { Link } from 'wouter';
import { ArrowUpRight } from 'lucide-react';
import { useListPersonalizedOpportunities, getListPersonalizedOpportunitiesQueryKey } from '@workspace/api-client-react';
import type { Opportunity } from '@workspace/api-client-react';
import { PageHead } from '@/components/workspace-shell';
import { ErrorPanel } from '@/components/brand';
import { EmptyBlock, ListSkeleton } from '@/components/events';
import { errMessage, pad } from '@/lib/beacon';
import { useTitle } from '@/lib/events';

const GROUPS: { kind: Opportunity['kind']; label: string; code: string }[] = [
  { kind: 'internal_event', label: 'Approved campus events', code: 'A' },
  { kind: 'open_team_role', label: 'Open team roles', code: 'B' },
  { kind: 'external_hackathon', label: 'External hackathons + competitions', code: 'C' },
];

const isExternalUrl = (h: string) => /^https:\/\//i.test(h);

function fmtDay(d: string | null) {
  if (!d) return 'NO DATE';
  const day = d.slice(0, 10);
  const dt = new Date(`${day}T00:00:00+05:30`);
  if (Number.isNaN(dt.getTime())) return d;
  return dt.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' }).toUpperCase();
}

function Row({ o, i }: { o: Opportunity; i: number }) {
  const ext = o.kind === 'external_hackathon';
  const body = (
    <>
      <div className="mono text-[11px] text-[#52524e] tracking-[0.06em]" data-testid={`text-opp-date-${o.kind}-${i}`}>{fmtDay(o.date)}</div>
      <div className="min-w-0">
        {ext && <span className="inline-block bg-[#e5a000] text-[#111] mono text-[10px] tracking-[0.08em] px-2 py-0.5 mb-2" data-testid={`tag-external-${i}`}>EXTERNAL — NOT FACULTY APPROVED</span>}
        <div className="text-[17px] font-bold tracking-[-0.02em] leading-tight flex items-start gap-2">{o.title}<ArrowUpRight size={15} className="shrink-0 mt-0.5 opacity-60" /></div>
        <div className="text-[14px] text-[#3a3a37] mt-1">{o.detail}</div>
        <div className="mt-3 border-l-2 border-[#ff3b00] pl-3 text-[13px]" data-testid={`text-opp-reason-${o.kind}-${i}`}>
          <span className="mono text-[10px] tracking-[0.08em] text-[#ff3b00] mr-2">WHY</span>{o.reason}
        </div>
      </div>
    </>
  );
  const cls = 'grid grid-cols-1 md:grid-cols-[140px_1fr] gap-2 md:gap-6 px-5 py-5 border-b border-[#d8d6d0] bg-white hover:bg-[#f6f5f0] snap accent-bar';
  return isExternalUrl(o.href) ? (
    <a href={o.href} target="_blank" rel="noopener noreferrer" className={cls} data-testid={`link-opp-${o.kind}-${i}`}>{body}</a>
  ) : (
    <Link href={o.href} className={cls} data-testid={`link-opp-${o.kind}-${i}`}>{body}</Link>
  );
}

export default function Opportunities() {
  useTitle('For you');
  const { data, isLoading, error, refetch, isFetching } = useListPersonalizedOpportunities({
    query: { queryKey: getListPersonalizedOpportunitiesQueryKey(), refetchOnMount: 'always', refetchInterval: 15000 },
  });
  // A failed refresh must not keep offering potentially withdrawn/full items
  // from an older response as if they were still eligible.
  const list = error ? [] : data ?? [];

  return (
    <>
      <PageHead index="FY" eyebrow="Local matching / private" title="For you">
        <span className="mono text-[11px] text-[#52524e] tracking-[0.08em]" data-testid="text-opp-count">
          {error ? 'UNAVAILABLE' : data ? `${pad(list.length)} MATCHES` : ' '}{isFetching && data ? ' / SYNCING' : ''}
        </span>
      </PageHead>
      <div className="px-5 md:px-10 py-8 space-y-8">
        <p className="mono text-[11px] text-[#52524e] tracking-[0.06em] max-w-[86ch]">
          RANKED ON THIS SERVER BY SIMPLE KEYWORD MATCHING AGAINST YOUR OWN SKILLS AND THE CATEGORIES OF EVENTS YOU REGISTERED FOR OR SAVED. NOTHING IS SENT TO AN AI SERVICE.{' '}
          <Link href="/workspace/profile" className="text-[#ff3b00] underline underline-offset-4" data-testid="link-edit-skills">EDIT SKILLS</Link>
        </p>
        {error && <ErrorPanel message={errMessage(error, 'Could not load opportunities.')} onRetry={() => refetch()} />}
        {isLoading && <ListSkeleton />}
        {!error && data && list.length === 0 && (
          <EmptyBlock code="NO MATCHES" title="Nothing matched yet." body="Add skills to your membership, or save and register for events, so local matching has something to work with.">
            <Link href="/workspace/profile" className="btn btn-ink btn-sm" data-testid="link-empty-skills">Add skills</Link>
          </EmptyBlock>
        )}
        {list.length > 0 && GROUPS.map((g) => {
          const rows = list.filter((o) => o.kind === g.kind);
          return (
            <section key={g.kind} className="snap-in" data-testid={`section-opp-${g.kind}`}>
              <div className="flex items-baseline gap-3 border-b border-[#111] pb-2">
                <span className="mono text-[11px] text-[#ff3b00]">{g.code}</span>
                <h2 className="text-[22px] font-extrabold tracking-[-0.03em]">{g.label}</h2>
                <span className="mono text-[11px] text-[#52524e] ml-auto">{pad(rows.length)}</span>
              </div>
              {rows.length === 0 ? (
                <p className="py-5 text-[14px] text-[#52524e] border-b border-[#d8d6d0]">No matches in this group right now.</p>
              ) : (
                <div className="border-x border-[#d8d6d0]">{rows.map((o, i) => <Row key={`${o.href}-${i}`} o={o} i={i} />)}</div>
              )}
            </section>
          );
        })}
      </div>
    </>
  );
}
