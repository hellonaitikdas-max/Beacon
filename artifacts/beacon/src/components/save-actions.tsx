import { useState } from 'react';
import { useIsMutating, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { Bookmark, BookmarkCheck, CalendarPlus } from 'lucide-react';
import {
  useSaveEvent, useUnsaveEvent, getListSavedEventsQueryKey, getGetEventQueryKey, getListEventsQueryKey,
  getListMyEventsQueryKey, getListReviewEventsQueryKey,
} from '@workspace/api-client-react';
import type { CampusEvent } from '@workspace/api-client-react';
import { errMessage } from '@/lib/beacon';
import { getGoogleCalendarUrl } from '@/lib/calendar';

const saveKey = (id: number) => ['event-saved-toggle', id] as const;

function patchCaches(qc: QueryClient, id: number, isSaved: boolean) {
  const patchList = (old: CampusEvent[] | undefined) => old?.map((x) => (x.id === id ? { ...x, isSaved } : x));
  for (const k of [getListEventsQueryKey(), getListMyEventsQueryKey(), getListReviewEventsQueryKey()]) {
    qc.setQueriesData<CampusEvent[]>({ queryKey: k }, patchList);
  }
  qc.setQueryData<CampusEvent>(getGetEventQueryKey(id), (old) => (old ? { ...old, isSaved } : old));
  if (!isSaved) qc.setQueryData<CampusEvent[]>(getListSavedEventsQueryKey(), (old) => old?.filter((x) => x.id !== id));
  qc.invalidateQueries({ queryKey: getListSavedEventsQueryKey() });
  qc.invalidateQueries({ queryKey: getListEventsQueryKey() });
  qc.invalidateQueries({ queryKey: getGetEventQueryKey(id) });
}

export function EventSaveActions({ e, compact = false }: { e: CampusEvent; compact?: boolean }) {
  const qc = useQueryClient();
  const [msg, setMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const busy = useIsMutating({ mutationKey: saveKey(e.id) }) > 0;
  const opts = (isSaved: boolean) => ({
    mutation: {
      mutationKey: saveKey(e.id),
      onSuccess: (r: { eventId: number; isSaved: boolean }) => {
        patchCaches(qc, r.eventId, r.isSaved);
        setMsg({ kind: 'ok', text: r.isSaved ? 'Saved to your list.' : 'Removed from saved.' });
      },
      onError: (err: unknown) => setMsg({ kind: 'err', text: errMessage(err, isSaved ? 'Could not save. Try again.' : 'Could not remove. Try again.') }),
    },
  });
  const save = useSaveEvent(opts(true));
  const unsave = useUnsaveEvent(opts(false));

  if (e.status !== 'approved') return null;
  let url: string | null = null;
  try { url = getGoogleCalendarUrl(e); } catch { url = null; }

  const toggle = () => {
    if (qc.isMutating({ mutationKey: saveKey(e.id) }) > 0) return;
    setMsg(null);
    if (e.isSaved) unsave.mutate({ id: e.id }); else save.mutate({ id: e.id });
  };
  const h = compact ? 'h-8 px-2.5 text-[10.5px]' : 'h-11 px-4 text-[11.5px]';

  return (
    <div className={compact ? 'mt-3' : ''}>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={toggle} disabled={busy} aria-pressed={e.isSaved} aria-busy={busy}
          aria-label={`${e.isSaved ? 'Remove from saved' : 'Save'}: ${e.title}`}
          className={`mono inline-flex items-center gap-2 ${h} border tracking-[0.08em] uppercase font-semibold snap disabled:opacity-50 disabled:cursor-wait ${e.isSaved ? 'bg-[#ff3b00] border-[#ff3b00] text-white hover:bg-[#111] hover:border-[#111]' : 'bg-white border-[#111] hover:bg-[#111] hover:text-[#f6f5f0]'}`}
          data-testid={`button-save-${e.id}`}>
          {e.isSaved ? <BookmarkCheck size={14} aria-hidden="true" /> : <Bookmark size={14} aria-hidden="true" />}
          {busy ? (e.isSaved ? 'Removing' : 'Saving') : e.isSaved ? 'Saved' : 'Save'}
        </button>
        {url ? (
          <a href={url} target="_blank" rel="noopener noreferrer"
            aria-label={`Open a prefilled Google Calendar draft for ${e.title} in a new tab`}
            title="Opens a prefilled Google Calendar draft. You still need to save it in Google Calendar."
            className={`mono inline-flex items-center gap-2 ${h} border border-[#d8d6d0] bg-white tracking-[0.08em] uppercase font-semibold hover:border-[#111] snap`}
            data-testid={`link-gcal-${e.id}`}>
            <CalendarPlus size={14} aria-hidden="true" /> Google Calendar draft
          </a>
        ) : <span role="alert" className="text-[12px] text-[#d9232e]">Calendar link unavailable: check the event schedule.</span>}
        <span role="status" aria-live="polite" className={`mono text-[11px] ${msg?.kind === 'err' ? 'text-[#d9232e]' : 'text-[#008a4b]'}`} data-testid={`status-save-${e.id}`}>
          {msg?.text ?? ''}
        </span>
      </div>
      {!compact && (
        <p className="mono text-[11px] text-[#52524e] mt-3 max-w-[70ch]">
          GOOGLE CALENDAR OPENS A PREFILLED DRAFT IN A NEW TAB. CONFIRM AND SAVE IT THERE; BEACON DOES NOT SYNC OR ACCESS YOUR CALENDAR.
        </p>
      )}
    </div>
  );
}
