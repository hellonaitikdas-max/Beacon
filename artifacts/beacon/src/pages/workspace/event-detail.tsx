import { useState } from 'react';
import { Link } from 'wouter';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { useGetEvent, getGetEventQueryKey } from '@workspace/api-client-react';
import type { CampusEvent, EventReviewInputDecision, Member } from '@workspace/api-client-react';
import { PageHead } from '@/components/workspace-shell';
import { ErrorPanel } from '@/components/brand';
import { CategoryTag, StatusTag } from '@/components/events';
import { RegistrationPanel } from '@/components/registration-panel';
import { EventTeams } from '@/components/teams/event-teams';
import { EventContacts } from '@/components/event-contacts';
import { EventSaveActions } from '@/components/save-actions';
import { ReviewDialog } from '@/components/review-dialog';
import { ReviewActions } from '@/pages/workspace/review';
import { EventDeleteDialog } from '@/components/event-delete-dialog';
import { canManage, errMessage, errStatus } from '@/lib/beacon';
import { participationText, dateParts, fmtEventDate, fmtTimestampIST, useTitle } from '@/lib/events';

export default function EventDetail({ me, id }: { me: Member; id: number }) {
  const valid = Number.isInteger(id) && id > 0;
  const { data: e, isLoading, error, refetch } = useGetEvent(id, {
    query: { queryKey: getGetEventQueryKey(id), enabled: valid, refetchInterval: 15000 },
  });
  useTitle(e ? e.title : 'Event');
  const [decision, setDecision] = useState<EventReviewInputDecision | null>(null);
  const [deleting, setDeleting] = useState<CampusEvent | null>(null);

  if (!valid || errStatus(error) === 404) {
    return <><PageHead index="02" eyebrow="Event" title="Not found" /><div className="px-5 md:px-10 py-8"><ErrorPanel message="This event does not exist or is not visible to you." /><Link href="/workspace/discover" className="btn btn-line btn-sm mt-4" data-testid="link-back-discover">Back to discover</Link></div></>;
  }
  if (error && !e) return <><PageHead index="02" eyebrow="Event" title="Event" /><div className="px-5 md:px-10 py-8"><ErrorPanel message={errMessage(error, 'Could not load the event.')} onRetry={() => refetch()} /></div></>;
  if (isLoading || !e) {
    return <div className="px-5 md:px-10 py-14 space-y-4"><div className="h-4 w-32 skeleton-bar" /><div className="h-14 w-2/3 skeleton-bar" /><div className="h-64 skeleton-bar mt-8" /></div>;
  }
  const owner = e.organiserId === me.id;
  const d = dateParts(e.date);

  return (
    <>
      <PageHead index="02" eyebrow={`Event #${e.id}`} title={<span className="break-words">{e.title}</span>}>
        <div className="flex flex-wrap items-center gap-2">
          <CategoryTag category={e.category} customCategory={e.customCategory} />
          {(owner || canManage(me.role) || e.status !== 'approved') && <StatusTag status={e.status} />}
        </div>
      </PageHead>
      <div className="px-5 md:px-10 pt-5">
        <Link href={owner ? '/workspace/my-events' : '/workspace/discover'} className="mono text-[11px] tracking-[0.08em] inline-flex items-center gap-2 hover:text-[#ff3b00]" data-testid="link-back"><ArrowLeft size={13} /> {owner ? 'MY EVENTS' : 'DISCOVER'}</Link>
      </div>
      <div className="px-5 md:px-10 py-6 grid grid-cols-1 lg:grid-cols-12 gap-px bg-[#d8d6d0] border border-[#d8d6d0] mx-5 md:mx-10 mb-10 p-0">
        <div className="lg:col-span-4 bg-[#111] text-[#f6f5f0] p-6 flex flex-col">
          <span className="mono text-[11px] tracking-[0.1em] text-[#ff3b00]">{d.dow} / IST</span>
          <span className="mono text-[96px] font-bold leading-[0.85] tracking-[-0.06em] mt-3">{d.day}</span>
          <span className="mono text-[14px] tracking-[0.1em]">{d.month} {d.year}</span>
          <span className="mono text-[28px] font-bold mt-6" data-testid="text-event-time">{e.startTime}–{e.endTime}</span>
        </div>
        <dl className="lg:col-span-8 bg-white mono text-[12px]">
          {[
            ['DATE', fmtEventDate(e.date)],
            ['VENUE', e.venue],
            ['REGISTER BY', fmtTimestampIST(e.registrationDeadline)],
            ['PARTICIPATION', participationText(e)],
            ['ORGANISER', e.organiserName],
            ['LAST UPDATED', fmtTimestampIST(e.updatedAt)],
          ].map(([k, v]) => (
            <div key={k} className="grid grid-cols-[130px_1fr] border-b border-[#d8d6d0] px-5 py-3"><dt className="text-[#52524e] tracking-[0.08em]">{k}</dt><dd className="font-semibold font-sans text-[14px] break-words">{v}</dd></div>
          ))}
          <div className="px-5 py-5 font-sans">
            <div className="eyebrow">Description</div>
            <p className="text-[15.5px] leading-[1.6] mt-3 whitespace-pre-wrap break-words" data-testid="text-event-description">{e.description}</p>
          </div>
          <EventContacts e={e} />
        </dl>
        {e.status === 'approved' && (
          <div className="lg:col-span-12 bg-white px-5 pb-5 pt-1" data-testid="panel-save-actions">
            <EventSaveActions e={e} />
          </div>
        )}
        <div className="lg:col-span-12 bg-white" data-testid="panel-registration-wrap">
          <RegistrationPanel e={e} />
        </div>
        {e.adminFeedback && (owner || canManage(me.role)) && (
          <div className="lg:col-span-12 bg-white" data-testid="panel-feedback">
            <div className="bg-[#0047ff] text-white mono text-[11px] tracking-[0.1em] px-5 py-2">FACULTY FEEDBACK</div>
            <p className="p-5 text-[15px] whitespace-pre-wrap">{e.adminFeedback}</p>
          </div>
        )}
        {(owner || canManage(me.role)) && (
          <div className="lg:col-span-12 bg-[#f6f5f0] p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <p className="text-[14.5px] text-[#3a3a37] max-w-[60ch]">
              {e.status === 'approved' ? 'This event is live on the timetable. Editing it pulls it back into review until faculty approve again.'
                : e.status === 'pending' ? 'Awaiting faculty review. You can still refine it; edits keep it pending.'
                : 'Address the feedback and resubmit. Saving sends it back to the review queue.'}
            </p>
            <div className="flex flex-wrap gap-2 shrink-0">
            {owner && <Link href={`/workspace/events/${e.id}/participants`} className="btn btn-ink btn-sm" data-testid="link-participants">Participants <ArrowRight size={14} /></Link>}
            <Link href={`/workspace/events/${e.id}/edit`} className="btn btn-signal btn-sm shrink-0" data-testid="link-edit-event">Edit event <ArrowRight size={14} /></Link>
            <button className="btn btn-danger btn-sm" onClick={() => setDeleting(e)} data-testid="button-delete-event">Delete event</button>
            </div>
          </div>
        )}
        {canManage(me.role) && (
          <div className="lg:col-span-12 bg-white p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="eyebrow">Faculty decision / v{e.version}</div>
            <ReviewActions e={e} onPick={setDecision} />
          </div>
        )}
      </div>
      {e.participationType === 'team' && <EventTeams e={e} me={me} />}
      <ReviewDialog event={decision ? e : null} decision={decision} onClose={() => setDecision(null)} />
      <EventDeleteDialog event={deleting} staff={canManage(me.role)} onClose={() => setDeleting(null)} />
    </>
  );
}
