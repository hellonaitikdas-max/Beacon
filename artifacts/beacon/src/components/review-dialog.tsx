import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useReviewEvent } from '@workspace/api-client-react';
import type { CampusEvent, EventReviewInputDecision } from '@workspace/api-client-react';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { useToast } from '@/hooks/use-toast';
import { errMessage, errStatus } from '@/lib/beacon';
import { invalidateEvents } from '@/lib/events';

const META: Record<EventReviewInputDecision, { label: string; bar: string; btn: string; verb: string }> = {
  approved: { label: 'Approve', bar: 'bg-[#008a4b] text-white', btn: 'btn-ink', verb: 'Approved' },
  rejected: { label: 'Reject', bar: 'bg-[#d9232e] text-white', btn: 'btn-danger', verb: 'Rejected' },
  changes_requested: { label: 'Request changes', bar: 'bg-[#0047ff] text-white', btn: 'btn-ink', verb: 'Changes requested' },
};

export function ReviewDialog({ event, decision, onClose }: { event: CampusEvent | null; decision: EventReviewInputDecision | null; onClose: () => void }) {
  const open = !!event && !!decision;
  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="p-0 gap-0 border border-[#111] bg-white max-w-lg">
        {event && decision && <Body key={`${event.id}-${decision}`} event={event} decision={decision} onClose={onClose} />}
      </DialogContent>
    </Dialog>
  );
}

function Body({ event, decision, onClose }: { event: CampusEvent; decision: EventReviewInputDecision; onClose: () => void }) {
  const qc = useQueryClient();
  const { toast } = useToast();
  const review = useReviewEvent();
  const [notes, setNotes] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const required = decision !== 'approved';
  const m = META[decision];
  const [version] = useState(event.version);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (required && !notes.trim()) { setErr('Feedback is required so the organiser knows what to fix.'); return; }
    setErr(null);
    review.mutate({ id: event.id, data: { decision, feedback: notes.trim(), expectedVersion: version } }, {
      onSuccess: () => {
        invalidateEvents(qc, event.id);
        toast({ title: m.verb, description: event.title });
        onClose();
      },
      onError: (x) => {
        invalidateEvents(qc, event.id);
        setErr(errStatus(x) === 409
          ? 'This event changed since you opened it (edited or already reviewed). Your notes are kept. Close, review the latest version, then decide again.'
          : errMessage(x, 'Could not save the decision.'));
      },
    });
  };

  return (
    <form onSubmit={submit}>
      <div className={`mono text-[11px] tracking-[0.1em] px-5 py-2 ${m.bar}`}>DECISION / {m.label.toUpperCase()}</div>
      <div className="p-5 md:p-6">
        <DialogTitle className="text-[22px] font-extrabold tracking-[-0.03em] leading-tight">{event.title}</DialogTitle>
        <DialogDescription className="text-[14px] text-[#52524e] mt-1">Submitted by {event.organiserName} · v{event.version}</DialogDescription>
        <label htmlFor="review-notes" className="eyebrow block mt-6 mb-2">{required ? 'Feedback for organiser (required)' : 'Feedback (optional)'}</label>
        <textarea id="review-notes" rows={5} maxLength={2000} className="field" value={notes} onChange={(e) => setNotes(e.target.value)}
          aria-invalid={!!err && required && !notes.trim()} data-testid="input-review-feedback" />
        <div className="mono text-[11px] text-[#52524e] mt-1 text-right">{notes.length} / 2000</div>
        {err && <p className="text-[13.5px] text-[#d9232e] mt-2 border-l-4 border-[#d9232e] pl-3" role="alert" data-testid="text-review-error">{err}</p>}
      </div>
      <div className="border-t border-[#d8d6d0] p-4 flex flex-col-reverse sm:flex-row sm:justify-end gap-3">
        <button type="button" className="btn btn-line btn-sm" onClick={onClose} data-testid="button-review-cancel">Cancel</button>
        <button type="submit" className={`btn btn-sm ${m.btn}`} disabled={review.isPending || (required && !notes.trim())} data-testid="button-review-confirm">
          {review.isPending ? 'Saving' : `Confirm ${m.label.toLowerCase()}`}
        </button>
      </div>
    </form>
  );
}
