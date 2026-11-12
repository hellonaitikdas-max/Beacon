import { useState } from 'react';
import { useLocation } from 'wouter';
import { useQueryClient } from '@tanstack/react-query';
import { useDeleteEvent, type CampusEvent } from '@workspace/api-client-react';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { useToast } from '@/hooks/use-toast';
import { errMessage } from '@/lib/beacon';
import { invalidateEvents } from '@/lib/events';

export function EventDeleteDialog({ event, staff, onClose }: { event: CampusEvent | null; staff: boolean; onClose: () => void }) {
  return <Dialog open={!!event} onOpenChange={(open) => { if (!open) onClose(); }}>
    <DialogContent>
      <DialogTitle>Delete event?</DialogTitle>
      <DialogDescription>This permanently removes the event, its teams and registrations. The organiser and registered members will be notified. This cannot be undone.</DialogDescription>
      {event && <DeleteForm key={`${event.id}-${event.version}`} event={event} staff={staff} onClose={onClose} />}
    </DialogContent>
  </Dialog>;
}

function DeleteForm({ event, staff, onClose }: { event: CampusEvent; staff: boolean; onClose: () => void }) {
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const remove = useDeleteEvent();
  const qc = useQueryClient();
  const [, nav] = useLocation();
  const { toast } = useToast();
  return <form className="space-y-4" onSubmit={(e) => {
    e.preventDefault(); setError('');
    remove.mutate({ id: event.id, data: { expectedVersion: event.version, note: staff ? note : undefined } }, {
      onSuccess: () => {
        onClose();
        nav('/workspace/discover');
        invalidateEvents(qc, event.id);
        toast({ title: 'Event deleted', description: 'The organiser and registered members were notified.' });
      },
      onError: (err) => setError(errMessage(err, 'Could not delete the event.')),
    });
  }}>
    <p className="font-semibold break-words">{event.title}</p>
    {staff && <label className="block space-y-2"><span>Note (optional)</span><textarea className="field" maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} aria-label="Event deletion note" disabled={remove.isPending} /></label>}
    {error && <p role="alert" className="text-red-600">{error}</p>}
    <div className="flex justify-end gap-3">
      <button type="button" className="btn btn-line btn-sm" onClick={onClose} disabled={remove.isPending}>Cancel</button>
      <button type="submit" className="btn btn-danger btn-sm" disabled={remove.isPending} data-testid="button-confirm-delete-event">{remove.isPending ? 'Deleting…' : 'Confirm deletion'}</button>
    </div>
  </form>;
}
