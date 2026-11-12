import { useState } from 'react';
import { Link, useLocation } from 'wouter';
import { ArrowLeft, Pencil, Trash2 } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { useDeleteTravelRoute, useGetTravelOptions, useGetTravelRoute, useUpdateTravelRoute, useRequestTravelLink, getGetTravelOptionsQueryKey, getGetTravelRouteQueryKey, getListNotificationsQueryKey } from '@workspace/api-client-react';
import type { Member, TravelRoute } from '@workspace/api-client-react';
import { useToast } from '@/hooks/use-toast';
import { ErrorPanel, SkeletonRows } from '@/components/brand';
import { EmptyBlock } from '@/components/events';
import { CoordinationNote, KindTag, Leg, MatchList, TravelGate } from '@/components/travel/travel-bits';
import { RouteFormView } from '@/components/travel/route-form';
import { ExternalBadge } from '@/components/teams/team-bits';
import { TeamLinks } from '@/components/travel/team-links';
import { errMessage, errStatus } from '@/lib/beacon';
import { fmtEventDate, fmtTimestampIST, useTitle } from '@/lib/events';
import { SEAT_LABEL, fmtInr, invalidateTravel, isDeparted, routeToForm, travelAllowed } from '@/lib/travel';

export default function TravelDetail({ me, id }: { me: Member; id: number }) {
  useTitle('Trip');
  if (!travelAllowed(me)) return <TravelGate />;
  return <Detail me={me} id={id} />;
}

function Detail({ me, id }: { me: Member; id: number }) {
  const qc = useQueryClient();
  const { toast } = useToast();
  const [, setLocation] = useLocation();
  const valid = Number.isInteger(id) && id > 0;
  const q = useGetTravelRoute(id, { query: { queryKey: getGetTravelRouteQueryKey(id), enabled: valid, refetchInterval: 10000, refetchOnMount: 'always' } });
  const opts = useGetTravelOptions({ query: { queryKey: getGetTravelOptionsQueryKey(), refetchInterval: 15000, refetchOnMount: 'always' } });
  const update = useUpdateTravelRoute();
  const del = useDeleteTravelRoute();
  const requestRideLink = useRequestTravelLink();
  const [snapshot, setSnapshot] = useState<TravelRoute | null>(null);
  const [requestingMatchId, setRequestingMatchId] = useState<number | null>(null);
  const [requestedMatchIds, setRequestedMatchIds] = useState<number[]>([]);
  const [formKey, setFormKey] = useState(0);
  const [serverError, setServerError] = useState<{ msg: string; stale: boolean } | null>(null);
  const [confirmDel, setConfirmDel] = useState(false);
  const [delError, setDelError] = useState<string | null>(null);
  const r = q.data;

  if (errStatus(q.error) === 403) return <TravelGate />;
  if (!valid || errStatus(q.error) === 404) return (
    <div className="p-5 md:p-10"><EmptyBlock code="TRIP / 404" title="Trip not found." body="It may have been deleted by the member who posted it.">
      <Link href="/workspace/travel" className="btn btn-line btn-sm" data-testid="link-back-travel">Back to travel</Link></EmptyBlock></div>
  );
  if (q.isLoading) return <div className="p-5 md:p-10"><SkeletonRows rows={6} /></div>;
  if (q.error || !r) return <div className="p-5 md:p-10"><ErrorPanel message={errMessage(q.error)} onRetry={() => q.refetch()} /></div>;

  const owner = r.creatorId === me.id;
  const gone = isDeparted(r.travelDate, r.travelTime);
  const openEdit = async () => {
    const latest = await q.refetch();
    if (latest.data && !latest.error) {
      setSnapshot(latest.data);
      setServerError(null);
      setFormKey((k) => k + 1);
    } else if (snapshot) {
      setServerError({ stale: true, msg: 'Could not reload the latest trip. Your draft is kept; try again.' });
    } else {
      toast({ title: 'Could not load the latest trip', description: 'Try again before starting an edit.', variant: 'destructive' });
    }
  };
  const eventLabel = r.event ? (r.eventAvailable ? r.event.title : 'Current event (no longer available)') : '';
  const sendRideLinkRequest = async (matchId: number) => {
    setRequestingMatchId(matchId);
    try {
      const result = await requestRideLink.mutateAsync({ id: r.id, matchId });
      if (result.sent) {
        setRequestedMatchIds((ids) => [...new Set([...ids, matchId])]);
        toast({ title: 'Ride-link request sent', description: 'The matched trip owner was notified and can contact you by email.' });
        qc.invalidateQueries({ queryKey: getListNotificationsQueryKey() });
      } else {
        setRequestedMatchIds((ids) => [...new Set([...ids, matchId])]);
        toast({ title: 'Request already sent', description: 'The matched trip owner has already received your request.' });
      }
    } catch (e) {
      toast({ title: 'Could not send request', description: errMessage(e), variant: 'destructive' });
    } finally {
      setRequestingMatchId(null);
    }
  };

  return (
    <>
      <div className="border-b border-[#d8d6d0] grid-guides">
        <div className="relative z-10 px-5 md:px-10 pt-8 md:pt-12 pb-8">
          <Link href="/workspace/travel" className="inline-flex items-center gap-2 mono text-[11px] tracking-[0.08em] hover:text-[#ff3b00] snap" data-testid="link-back"><ArrowLeft size={13} /> TRAVEL BOARD</Link>
          <div className="flex flex-wrap items-center gap-2 mt-6"><KindTag type={r.type} />{gone && <span className="mono text-[10.5px] px-2 py-1 border border-[#9a9890] text-[#52524e]">DEPARTED</span>}</div>
          <div className="mt-4" data-testid="text-route-leg"><Leg origin={r.origin} destination={r.destination} big /></div>
          <div className="grid grid-cols-2 md:grid-cols-4 border border-[#111] bg-white mt-8 max-w-4xl">
            {[['Date', fmtEventDate(r.travelDate)], ['Departs', `${r.travelTime} IST`], [SEAT_LABEL[r.type], String(r.seatsAvailable)], ['Budget / seat', fmtInr(r.budgetInr)]].map(([k, v], i) => (
              <div key={k} className={`p-4 ${i % 2 ? '' : 'border-r'} md:border-r border-[#d8d6d0] ${i < 2 ? 'border-b md:border-b-0' : ''}`}><div className="mono text-[10.5px] uppercase tracking-[0.08em] text-[#52524e]">{k}</div><div className="text-[18px] font-bold mt-1" data-testid={`text-stat-${i}`}>{v}</div></div>
            ))}
          </div>
          <div className="mono text-[11px] text-[#52524e] mt-4">Posted by {r.creatorName} / updated {fmtTimestampIST(r.updatedAt)}</div>
          {owner && !snapshot && (
            <div className="flex flex-wrap gap-3 mt-6">
              <button className="btn btn-ink btn-sm" disabled={gone || q.isFetching} onClick={openEdit} data-testid="button-edit-route"><Pencil size={13} /> Edit trip</button>
              <button className="btn btn-danger btn-sm" onClick={() => { setConfirmDel(true); setDelError(null); }} data-testid="button-delete-route"><Trash2 size={13} /> Delete</button>
              {gone && <span className="text-[13px] text-[#52524e] self-center">Departed trips can be deleted but not edited.</span>}
            </div>
          )}
          {confirmDel && (
            <div className="mt-5 max-w-xl border border-[#d9232e] bg-white p-5" data-testid="panel-confirm-delete">
              <p className="font-semibold">Delete this trip for everyone?</p>
              <p className="text-[13.5px] text-[#52524e] mt-1">Linked teams are detached and it disappears from other members' matches.</p>
              {delError && <p className="text-[13px] text-[#8e1219] mt-2">{delError}</p>}
              <div className="flex gap-3 mt-4">
                <button className="btn btn-danger btn-sm" disabled={del.isPending} data-testid="button-confirm-delete"
                  onClick={() => del.mutate({ id: r.id, data: { expectedVersion: r.version } }, {
                    onSuccess: () => { invalidateTravel(qc); toast({ title: 'Trip deleted' }); setLocation('/workspace/travel'); },
                    onError: (e) => { setDelError(errStatus(e) === 409 ? 'This trip changed since you loaded it. Review the latest details, then try again.' : errMessage(e)); q.refetch(); },
                  })}>{del.isPending ? 'Deleting...' : 'Delete trip'}</button>
                <button className="btn btn-line btn-sm" onClick={() => setConfirmDel(false)} data-testid="button-cancel-delete">Keep it</button>
              </div>
            </div>
          )}
        </div>
      </div>
      {snapshot && (
        <section className="border-b border-[#d8d6d0] bg-white">
          <div className="px-5 md:px-10 pt-6 eyebrow">Editing / version {snapshot.version}</div>
          <RouteFormView key={formKey} initial={routeToForm(snapshot)} events={opts.data?.events ?? []}
            currentEvent={snapshot.event ? { key: snapshot.event.key, label: snapshot.eventAvailable ? snapshot.event.title : 'Current event (no longer available)' } : null}
            eventLocked={r.hasLinkedTeams} submitting={update.isPending} submitLabel="Save changes" serverError={serverError?.msg}
            onCancel={() => { setSnapshot(null); setServerError(null); }}
            extra={serverError?.stale && <button type="button" className="btn btn-line btn-sm justify-self-start" disabled={q.isFetching} onClick={openEdit} data-testid="button-reload-latest">Discard draft and load latest</button>}
            onSubmit={(data) => { setServerError(null); update.mutate({ id: r.id, data: { ...data, expectedVersion: snapshot.version } }, {
              onSuccess: () => { invalidateTravel(qc); setSnapshot(null); toast({ title: 'Trip updated' }); },
              onError: (e) => { const stale = errStatus(e) === 409; setServerError({ stale, msg: stale ? 'Someone changed this trip since you started editing. Your draft is kept; reload the latest version to save.' : errMessage(e) }); },
            }); }} />
        </section>
      )}
      <div className="px-5 md:px-10 py-5 border-b border-[#d8d6d0]"><CoordinationNote /></div>
      {opts.error && <div className="px-5 md:px-10 py-4"><ErrorPanel message="Could not load event and team choices." onRetry={() => opts.refetch()} /></div>}
      <div className="md:grid md:grid-cols-2">
        <section className="md:border-r border-b border-[#d8d6d0]">
          <div className="px-5 md:px-10 py-4 border-b border-[#d8d6d0] flex items-center gap-3"><span className="mono text-[11px] text-[#ff3b00]">A</span><span className="eyebrow">Event + teams</span></div>
          <div className="px-5 md:px-10 py-5 border-b border-[#d8d6d0]" data-testid="text-route-event">
            {!r.event ? <p className="text-[14px] text-[#52524e]">Not tied to an event.</p>
              : !r.eventAvailable ? <p className="text-[14px] text-[#52524e]">{eventLabel}. Its details are hidden.</p>
              : <div><div className="font-semibold">{r.event.eventId ? <Link href={`/workspace/events/${r.event.eventId}`} className="underline underline-offset-4 hover:text-[#ff3b00]" data-testid="link-route-event">{r.event.title}</Link> : r.event.title}</div>
                  <div className="mono text-[11px] text-[#52524e] mt-1">{r.event.kind === 'external' ? <ExternalBadge /> : 'INTERNAL'}{r.event.date ? ` / ${fmtEventDate(r.event.date)}` : ''}</div></div>}
          </div>
          <TeamLinks r={r} me={me} options={opts.data} />
        </section>
        <section className="border-b border-[#d8d6d0]">
          <div className="px-5 md:px-10 py-4 border-b border-[#d8d6d0] flex items-center gap-3"><span className="mono text-[11px] text-[#ff3b00]">B</span><span className="eyebrow">Possible matches</span><span className="mono text-[11px] ml-auto">{String(r.matches.length).padStart(2, '0')}</span></div>
          <MatchList matches={r.matches} destination={r.destination} date={r.travelDate} canRequest={owner && !gone}
            routeOwnerId={r.creatorId} meId={me.id} requestingId={requestingMatchId} requestedIds={requestedMatchIds} onRequest={sendRideLinkRequest} />
        </section>
      </div>
    </>
  );
}
