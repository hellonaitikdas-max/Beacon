import { useEffect, useState } from 'react';
import { Link, useLocation } from 'wouter';
import { useQueryClient } from '@tanstack/react-query';
import { useCreateEvent, useGetEvent, useUpdateEvent, getGetEventQueryKey } from '@workspace/api-client-react';
import type { CampusEvent, Member } from '@workspace/api-client-react';
import { PageHead } from '@/components/workspace-shell';
import { ErrorPanel } from '@/components/brand';
import { EventForm, OrganiserGate, StatusTag } from '@/components/events';
import { useToast } from '@/hooks/use-toast';
import { canManage, errMessage, errStatus } from '@/lib/beacon';
import { canOrganise, eventToForm, invalidateEvents, useTitle } from '@/lib/events';

function isVersionConflict(msg: string) {
  return /version|changed since|modified|reviewed or edited|stale|out of date/i.test(msg) && !/venue|booked|overlap/i.test(msg);
}

function ServerError({ msg }: { msg: string }) {
  return <p className="border-l-4 border-[#d9232e] bg-[#fbeeee] px-4 py-3 text-[14px] text-[#8e1219]" role="alert" data-testid="text-server-error">{msg}</p>;
}

export function NewEvent({ me }: { me: Member }) {
  useTitle('Submit event');
  const [, nav] = useLocation();
  const qc = useQueryClient();
  const { toast } = useToast();
  const create = useCreateEvent();
  const [err, setErr] = useState<string | null>(null);
  if (!canOrganise(me.role)) return (<><PageHead index="03" eyebrow="New submission" title="Submit event" /><OrganiserGate /></>);
  return (
    <>
      <PageHead index="03" eyebrow="New submission" title="Submit event">
        <p className="text-[14px] text-[#52524e] max-w-[36ch]">Goes straight to the faculty review queue. Members see it only after approval.</p>
      </PageHead>
      <div className="px-5 md:px-10 py-8 max-w-5xl">
        <EventForm submitLabel="Submit for review" manage={me.role === 'admin'} pending={create.isPending} serverError={err ? <ServerError msg={err} /> : undefined}
          onCancel={() => nav('/workspace/my-events')}
          onSubmit={(data) => {
            setErr(null);
            create.mutate({ data }, {
              onSuccess: (ev) => {
                invalidateEvents(qc, ev.id);
                toast({ title: 'Submitted for review', description: ev.title });
                nav(`/workspace/events/${ev.id}`);
              },
              onError: (x) => setErr(errMessage(x, 'Could not submit the event. Your draft is kept.')),
            });
          }} />
      </div>
    </>
  );
}

export function EditEvent({ me, id }: { me: Member; id: number }) {
  useTitle('Revise event');
  const valid = Number.isInteger(id) && id > 0;
  const { data, isLoading, isFetching, isFetchedAfterMount, error, refetch } = useGetEvent(id, { query: { queryKey: getGetEventQueryKey(id), enabled: valid, refetchOnMount: 'always' } });
  // First fetch fresh data for this visit, then freeze the editing snapshot.
  // Freezing cached data before the mount refetch completes hides new feedback
  // and starts the user with a stale expectedVersion.
  const [snap, setSnap] = useState<CampusEvent | null>(null);
  const [formKey, setFormKey] = useState(0);
  const currentSnap = snap?.id === id ? snap : null;
  useEffect(() => {
    if (!currentSnap && data?.id === id && isFetchedAfterMount && !isFetching && !error) {
      setSnap(data);
    }
  }, [currentSnap, data, id, isFetchedAfterMount, isFetching, error]);

  const head = <PageHead index="03" eyebrow={`Event #${valid ? id : '—'}`} title="Revise event" />;
  if (!valid || errStatus(error) === 404) return <>{head}<div className="px-5 md:px-10 py-8"><ErrorPanel message="This event does not exist in your institution." /></div></>;
  if (error && !currentSnap) return <>{head}<div className="px-5 md:px-10 py-8"><ErrorPanel message={errMessage(error, 'Could not load the event.')} onRetry={() => refetch()} /></div></>;
  if (isLoading || !currentSnap) return <>{head}<div className="px-5 md:px-10 py-8"><div className="h-[520px] max-w-5xl skeleton-bar" /></div></>;
  if (currentSnap.organiserId !== me.id && !canManage(me.role)) {
    return <>{head}<div className="px-5 md:px-10 py-8"><ErrorPanel message="Only the organiser, faculty or admin can edit this event." /><Link href={`/workspace/events/${id}`} className="btn btn-line btn-sm mt-4" data-testid="link-back-detail">View event</Link></div></>;
  }
  return (
    <EditInner key={`${id}-${formKey}`} me={me} snap={currentSnap} reload={async () => {
      const r = await refetch();
      if (r.error) throw r.error;
      if (r.data) { setSnap(r.data); setFormKey((k) => k + 1); }
    }} />
  );
}

function EditInner({ me, snap, reload }: { me: Member; snap: CampusEvent; reload: () => Promise<void> }) {
  const [, nav] = useLocation();
  const qc = useQueryClient();
  const { toast } = useToast();
  const update = useUpdateEvent();
  const [err, setErr] = useState<string | null>(null);
  const [conflict, setConflict] = useState(false);
  const [reloading, setReloading] = useState(false);
  const [reloadError, setReloadError] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [acknowledged, setAcknowledged] = useState(false);

  return (
    <>
      <PageHead index="03" eyebrow={`Event #${snap.id} / v${snap.version}`} title="Revise event">
        <div className="flex items-center gap-3"><span className="eyebrow">Current</span><StatusTag status={snap.status} /></div>
      </PageHead>
      <div className="px-5 md:px-10 py-8 max-w-5xl space-y-6">
        {snap.adminFeedback && snap.status !== 'pending' && (
          <div className="border border-[#0047ff] bg-white" data-testid="panel-feedback">
            <div className="bg-[#0047ff] text-white mono text-[11px] tracking-[0.1em] px-4 py-2">FACULTY FEEDBACK</div>
            <p className="p-4 text-[15px] whitespace-pre-wrap">{snap.adminFeedback}</p>
          </div>
        )}
        <div className="border-l-4 border-[#e5a000] bg-white px-4 py-3 text-[14px]">
          <p>Saving any change returns this event to <b>pending review</b>, cancels all existing registrations, and notifies registered members. They must register again after approval. Event teams are kept.</p>
          <label className="flex items-start gap-3 mt-3"><input type="checkbox" checked={acknowledged} onChange={(e) => setAcknowledged(e.target.checked)} data-testid="checkbox-cancel-registrations" /><span>I understand that existing registrations will be cancelled.</span></label>
        </div>
        {canManage(me.role) && <label className="block space-y-2"><span className="eyebrow">Note to organiser and registered members (optional)</span><textarea className="field" maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} aria-label="Event edit note" /></label>}
        <EventForm initial={eventToForm(snap)} submitLabel="Save and resubmit" pending={update.isPending} manage={me.role === 'admin'}
          onCancel={() => nav(`/workspace/events/${snap.id}`)}
          serverError={conflict ? (
            <div className="border border-[#d9232e] bg-white" role="alert" data-testid="panel-conflict">
              <div className="bg-[#d9232e] text-white mono text-[11px] tracking-[0.1em] px-4 py-2">409 / VERSION CONFLICT</div>
              <div className="p-4 flex flex-col md:flex-row md:items-center gap-4 justify-between">
                <p className="text-[14.5px]">This event changed since you opened it (reviewed or edited elsewhere). Your draft is still here and was not saved. Copy anything you need, then reload the latest version.</p>
                <button type="button" className="btn btn-line btn-sm shrink-0" disabled={reloading}
                   onClick={async () => {
                     setReloading(true); setReloadError(null);
                     try { await reload(); }
                     catch (x) { setReloadError(errMessage(x, 'Could not load the latest version. Your draft is still here.')); }
                     finally { setReloading(false); }
                   }} data-testid="button-reload-conflict">
                  {reloading ? 'Loading' : 'Discard draft and reload'}
                </button>
              </div>
               {reloadError && <p className="px-4 pb-4 text-[14px] text-[#d9232e]" role="alert">{reloadError}</p>}
            </div>
          ) : err ? <ServerError msg={err} /> : undefined}
          onSubmit={(input) => {
            setErr(null); setConflict(false);
            if (!acknowledged) { setErr('Confirm that existing registrations will be cancelled before saving.'); return; }
            update.mutate({ id: snap.id, data: { ...input, expectedVersion: snap.version, note: canManage(me.role) ? note : undefined } }, {
              onSuccess: (ev) => {
                invalidateEvents(qc, ev.id);
                toast({ title: 'Resubmitted for review', description: ev.title });
                nav(`/workspace/events/${ev.id}`);
              },
              onError: (x) => {
                const msg = errMessage(x, 'Could not save changes. Your draft is kept.');
                // 409 covers both stale versions and venue double-booking; only the
                // former should offer a reload. Venue conflicts show the server text.
                if (errStatus(x) === 409 && isVersionConflict(msg)) setConflict(true);
                else setErr(msg);
              },
            });
          }} />
      </div>
    </>
  );
}
