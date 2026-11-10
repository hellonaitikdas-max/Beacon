import { useMemo, useState } from 'react';
import { useLocation } from 'wouter';
import { Plus } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { useCreateTravelRoute, useGetTravelOptions, useListTravelRoutes, getGetTravelOptionsQueryKey, getListTravelRoutesQueryKey } from '@workspace/api-client-react';
import type { Member } from '@workspace/api-client-react';
import { useToast } from '@/hooks/use-toast';
import { PageHead } from '@/components/workspace-shell';
import { ErrorPanel, SkeletonRows } from '@/components/brand';
import { EmptyBlock } from '@/components/events';
import { CoordinationNote, RouteRow, TravelGate } from '@/components/travel/travel-bits';
import { RouteFormView } from '@/components/travel/route-form';
import { errMessage, errStatus, pad } from '@/lib/beacon';
import { useTitle } from '@/lib/events';
import { invalidateTravel, isDeparted, travelAllowed } from '@/lib/travel';

export default function Travel({ me }: { me: Member }) {
  useTitle('Travel');
  const allowed = travelAllowed(me);
  if (!allowed) return <><PageHead index="07" eyebrow="Campus travel board" title="Travel" /><TravelGate /></>;
  return <TravelBoard me={me} />;
}

function TravelBoard({ me }: { me: Member }) {
  const qc = useQueryClient();
  const { toast } = useToast();
  const [, setLocation] = useLocation();
  const [creating, setCreating] = useState(false);
  const [formKey, setFormKey] = useState(0);
  const [serverError, setServerError] = useState<string | null>(null);
  const [filter, setFilter] = useState<'all' | 'ride_needed' | 'ride_offered' | 'mine'>('all');
  const q = useListTravelRoutes({ query: { queryKey: getListTravelRoutesQueryKey(), refetchInterval: 12000, refetchOnMount: 'always' } });
  const opts = useGetTravelOptions({ query: { queryKey: getGetTravelOptionsQueryKey(), refetchInterval: 15000, refetchOnMount: 'always' } });
  const create = useCreateTravelRoute();

  const rows = useMemo(() => (q.data ?? []).filter((r) => filter === 'all' ? true : filter === 'mine' ? r.creatorId === me.id : r.type === filter), [q.data, filter, me.id]);
  const upcoming = rows.filter((r) => !isDeparted(r.travelDate, r.travelTime));
  const past = rows.filter((r) => isDeparted(r.travelDate, r.travelTime));

  if (errStatus(q.error) === 403) return <><PageHead index="07" eyebrow="Campus travel board" title="Travel" /><TravelGate /></>;

  return (
    <>
      <PageHead index="07" eyebrow="Campus travel board" title={<>Who is going<br />where, when.</>}>
        <button className="btn btn-signal btn-sm" onClick={() => { setCreating((v) => !v); setServerError(null); }} data-testid="button-toggle-create-route"><Plus size={14} /> Post a trip</button>
      </PageHead>
      <div className="px-5 md:px-10 py-5 border-b border-[#d8d6d0]"><CoordinationNote /></div>
      {creating && (
        <section className="border-b border-[#d8d6d0] bg-white">
          <div className="px-5 md:px-10 pt-6 eyebrow">New trip</div>
          {opts.isLoading && <p className="px-5 md:px-10 pt-4 text-[14px]">Loading eligible events…</p>}
          {opts.error && <div className="px-5 md:px-10 pt-4"><ErrorPanel message="Could not load eligible events. Retry to associate an event, or post without one." onRetry={() => opts.refetch()} /></div>}
          <RouteFormView key={formKey} events={opts.data?.events ?? []} submitting={create.isPending} submitLabel="Post trip" serverError={serverError}
            onCancel={() => { setCreating(false); setServerError(null); setFormKey((k) => k + 1); }}
            onSubmit={(data) => { setServerError(null); create.mutate({ data }, {
              onSuccess: (r) => { invalidateTravel(qc); setFormKey((k) => k + 1); setCreating(false); toast({ title: 'Trip posted' }); setLocation(`/workspace/travel/${r.id}`); },
              onError: (e) => setServerError(errMessage(e)),
            }); }} />
        </section>
      )}
      <div className="px-5 md:px-10 border-b border-[#d8d6d0] flex overflow-x-auto">
        {([['all', 'All'], ['ride_offered', 'Offered'], ['ride_needed', 'Needed'], ['mine', 'Mine']] as const).map(([k, l]) => (
          <button key={k} onClick={() => setFilter(k)} className={`h-12 px-4 mono text-[11px] tracking-[0.08em] uppercase border-b-2 snap ${filter === k ? 'border-[#ff3b00] font-semibold' : 'border-transparent text-[#52524e] hover:text-[#111]'}`} data-testid={`button-filter-${k}`}>{l}</button>
        ))}
      </div>
      {q.isLoading ? <SkeletonRows rows={5} /> : q.error ? <div className="p-5 md:p-10"><ErrorPanel message={errMessage(q.error)} onRetry={() => q.refetch()} /></div>
        : !q.data?.length ? (
          <div className="p-5 md:p-10"><EmptyBlock code="TRAVEL / 00" title="The board is empty." body="Post the first trip. Others heading the same way on the same day will show up as matches.">
            <button className="btn btn-signal btn-sm mt-5" onClick={() => setCreating(true)} data-testid="button-empty-create-route">Post a trip</button>
          </EmptyBlock></div>
        ) : (
          <>
            <Section index="A" label="Upcoming departures" count={upcoming.length}>{upcoming.map((r) => <RouteRow key={r.id} r={r} meId={me.id} />)}</Section>
            {past.length > 0 && <Section index="B" label="Departed" count={past.length}>{past.map((r) => <RouteRow key={r.id} r={r} meId={me.id} />)}</Section>}
          </>
        )}
    </>
  );
}

function Section({ index, label, count, children }: { index: string; label: string; count: number; children: React.ReactNode }) {
  return (
    <section>
      <div className="px-5 md:px-10 py-4 border-b border-[#d8d6d0] flex items-center gap-3"><span className="mono text-[11px] text-[#ff3b00]">{index}</span><span className="eyebrow">{label}</span><span className="mono text-[11px] ml-auto">{pad(count)}</span></div>
      {count ? children : <p className="px-5 md:px-10 py-6 text-[14px] text-[#52524e] border-b border-[#d8d6d0]">Nothing in this view.</p>}
    </section>
  );
}
