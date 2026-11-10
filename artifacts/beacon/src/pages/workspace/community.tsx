import { useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { useQueries, useQueryClient } from '@tanstack/react-query';
import { Send, Trash2 } from 'lucide-react';
import {
  useListChatMessages, usePostChatMessage, useDeleteChatMessage,
  getListChatMessagesQueryKey, getListChatMessagesQueryOptions,
} from '@workspace/api-client-react';
import type { ChatMessage, Member } from '@workspace/api-client-react';
import { PageHead } from '@/components/workspace-shell';
import { ErrorPanel, RoleTag, SkeletonRows } from '@/components/brand';
import { EmptyBlock } from '@/components/events';
import { ConfirmAction, RefreshStatus } from '@/components/community/confirm';
import { canManage, errMessage } from '@/lib/beacon';
import { useTitle } from '@/lib/events';

const MAX = 2000;
const PAGE = 100;

function stamp(iso: string) {
  const d = new Date(iso);
  return d.toLocaleString(undefined, { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
}

export default function Community({ me }: { me: Member }) {
  useTitle('Campus chat');
  const qc = useQueryClient();
  const manage = canManage(me.role);
  const latest = useListChatMessages(undefined, { query: { queryKey: getListChatMessagesQueryKey(), refetchInterval: 5000 } });
  const [cursors, setCursors] = useState<number[]>([]);
  const older = useQueries({
    queries: cursors.map((beforeId) => ({ ...getListChatMessagesQueryOptions({ beforeId }), refetchInterval: 30000 })),
  });
  const [draft, setDraft] = useState('');
  const [sendError, setSendError] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const post = usePostChatMessage();
  const del = useDeleteChatMessage();
  const endRef = useRef<HTMLDivElement>(null);

  // Each page is authoritative for its own id range, so deletions surface on refetch.
  const messages = useMemo(() => {
    const map = new Map<number, ChatMessage>();
    for (const q of older) for (const m of q.data ?? []) map.set(m.id, m);
    for (const m of latest.data ?? []) map.set(m.id, m);
    return [...map.values()].sort((a, b) => a.id - b.id);
  }, [latest.data, older]);

  const lastPage = cursors.length === 0 ? latest.data : older[older.length - 1]?.data;
  const lastPageLoading = cursors.length > 0 && older[older.length - 1]?.isLoading;
  const lastPageError = cursors.length > 0 ? older[older.length - 1]?.error : null;
  const hasMore = (lastPage?.length ?? 0) >= PAGE;

  const newestId = latest.data?.[0]?.id;
  useEffect(() => { endRef.current?.scrollIntoView({ block: 'nearest' }); }, [newestId]);

  const invalidate = () => qc.invalidateQueries({ queryKey: getListChatMessagesQueryKey() });

  const loadOlder = () => {
    const oldest = messages[0]?.id;
    if (oldest && !cursors.includes(oldest)) setCursors((c) => [...c, oldest]);
  };

  const trimmed = draft.trim();
  const tooLong = trimmed.length > MAX;
  const send = (e?: FormEvent) => {
    e?.preventDefault();
    if (!trimmed || tooLong || post.isPending) return;
    setSendError(null);
    post.mutate({ data: { body: trimmed } }, {
      onSuccess: () => { setDraft(''); invalidate(); },
      onError: (err) => setSendError(errMessage(err, 'Message not sent. Your draft is kept.')),
    });
  };
  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); }
  };
  const remove = (id: number) => {
    setDeleteError(null);
    del.mutate({ id }, {
      onSuccess: () => invalidate(),
      onError: (err) => setDeleteError(errMessage(err, 'Could not remove message.')),
    });
  };

  return (
    <>
      <PageHead index="C1" eyebrow="One verified room for the whole campus" title="Campus chat">
        <RefreshStatus fetching={latest.isFetching} failed={!!latest.error && !!latest.data} every="5 SECONDS" testId="status-chat-refresh" />
      </PageHead>
      <div className="border-b border-[#d8d6d0] px-5 md:px-10 py-3 bg-white">
        <p className="text-[13px] text-[#52524e]">Only verified members of your institution can read or post. New messages appear automatically every 5 seconds. Plain text only. {manage ? 'You can remove any message as a moderator.' : 'Faculty and admins moderate this room.'}</p>
      </div>

      {latest.isLoading ? <SkeletonRows rows={6} />
        : latest.error && !latest.data ? <div className="p-5 md:p-10"><ErrorPanel message={errMessage(latest.error, 'Chat could not be loaded.')} onRetry={() => latest.refetch()} /></div>
        : (
          <section aria-label="Campus chat messages" className="px-5 md:px-10 py-6">
            {deleteError && <div role="alert" className="mb-4 border-l-4 border-[#d9232e] bg-[#fbeeee] px-4 py-3 text-[14px] text-[#8e1219]" data-testid="text-delete-error">{deleteError}</div>}
            {messages.length === 0 ? (
              <EmptyBlock code="CHAT / 00" title="The room is quiet." body="Start the first thread. Everyone here is a verified member of your campus." />
            ) : (
              <>
                <div className="mb-4">
                  {lastPageError ? (
                    <div className="flex items-center gap-3"><span role="alert" className="text-[13px] text-[#d9232e]">{errMessage(lastPageError, 'Older messages failed to load.')}</span>
                      <button className="btn btn-line btn-sm" onClick={() => older[older.length - 1]?.refetch()} data-testid="button-retry-older">Retry</button></div>
                  ) : hasMore ? (
                    <button className="btn btn-line btn-sm" onClick={loadOlder} disabled={!!lastPageLoading} data-testid="button-load-older">{lastPageLoading ? 'Loading…' : 'Load older messages'}</button>
                  ) : (
                    <div className="eyebrow">Start of campus history</div>
                  )}
                </div>
                <ol className="border-t border-[#d8d6d0]" data-testid="list-chat-messages">
                  {messages.map((m) => {
                    const mine = m.authorId === me.id;
                    return (
                      <li key={m.id} className={`group grid grid-cols-[4px_1fr] border-b border-[#d8d6d0] ${mine ? 'bg-white' : ''}`} data-testid={`row-message-${m.id}`}>
                        <span className={mine ? 'bg-[#ff3b00]' : 'bg-transparent'} aria-hidden />
                        <div className="px-4 py-3">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-semibold text-[14px]" data-testid={`text-message-author-${m.id}`}>{m.authorName}{mine && <span className="text-[#52524e] font-normal"> (you)</span>}</span>
                            <RoleTag role={m.authorRole} />
                            <time className="mono text-[10.5px] text-[#52524e]" dateTime={m.createdAt}>{stamp(m.createdAt)}</time>
                            {manage && (
                              <span className="ml-auto opacity-100 md:opacity-0 md:group-hover:opacity-100 md:focus-within:opacity-100 snap">
                                <ConfirmAction label="Remove" confirmLabel="Remove" prompt={mine ? 'REMOVE YOUR MESSAGE?' : 'REMOVE AS MODERATOR?'}
                                  icon={<Trash2 size={12} />} pending={del.isPending && del.variables?.id === m.id} onConfirm={() => remove(m.id)} testId={`button-delete-message-${m.id}`} />
                              </span>
                            )}
                          </div>
                          <p className="text-[15px] mt-1 whitespace-pre-wrap break-words" data-testid={`text-message-body-${m.id}`}>{m.body}</p>
                        </div>
                      </li>
                    );
                  })}
                </ol>
                <div ref={endRef} />
              </>
            )}
          </section>
        )}

      <form onSubmit={send} className="sticky bottom-0 z-20 border-t border-[#111] bg-[#f6f5f0] px-5 md:px-10 py-4" aria-label="Send a message">
        <label htmlFor="chat-draft" className="eyebrow">Message the campus</label>
        <div className="flex gap-3 mt-2 items-end">
          <textarea id="chat-draft" className="field" rows={2} value={draft} disabled={post.isPending} onChange={(e) => setDraft(e.target.value)} onKeyDown={onKey}
            placeholder="Ask a question or share an update." aria-invalid={tooLong} aria-describedby="chat-count chat-keyboard-hint" data-testid="input-chat-message" />
          <button type="submit" className="btn btn-signal shrink-0" disabled={!trimmed || tooLong || post.isPending} data-testid="button-send-message" aria-label="Send message">
            {post.isPending ? 'Sending' : 'Send'} <Send size={14} />
          </button>
        </div>
        <div className="flex justify-between gap-3 mt-2">
          <span role="alert" className="text-[13px] text-[#d9232e]" data-testid="text-send-error">{sendError}</span>
          <span id="chat-count" className={`mono text-[10.5px] ${tooLong ? 'text-[#d9232e]' : 'text-[#52524e]'}`}>{trimmed.length}/{MAX}</span>
        </div>
        <p id="chat-keyboard-hint" className="mono text-[10px] text-[#52524e] mt-1">Enter to send / Shift+Enter for a new line</p>
      </form>
    </>
  );
}
