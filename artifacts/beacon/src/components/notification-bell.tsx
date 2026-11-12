import { useEffect, useState } from 'react';
import { Link, useLocation } from 'wouter';
import { useQueryClient } from '@tanstack/react-query';
import * as PopoverPrimitive from '@radix-ui/react-popover';
import { Bell } from 'lucide-react';
import {
  useListNotifications,
  getListNotificationsQueryKey,
  useSetNotificationRead,
  useMarkAllNotificationsRead,
  useRespondContactInvitation,
} from '@workspace/api-client-react';
import type { Notification } from '@workspace/api-client-react';
import { useToast } from '@/hooks/use-toast';
import { errMessage, fmtDate, fmtTime } from '@/lib/beacon';

const KIND_LABEL: Record<Notification['kind'], string> = {
  event_status: 'EVENT STATUS',
  team_join_request: 'JOIN REQUEST',
  team_application_accepted: 'ACCEPTED',
  external_team_created: 'EXTERNAL EVENT',
  poc_invitation: 'CONTACT INVITE',
  poc_response: 'CONTACT REPLY',
  travel_match: 'TRAVEL MATCH',
  travel_link_request: 'RIDE LINK REQUEST',
};

const PAGE = 12;

export function NotificationBell() {
  const [open, setOpen] = useState(false);
  const [shown, setShown] = useState(PAGE);
  const [loc] = useLocation();
  const qc = useQueryClient();
  const { toast } = useToast();
  const key = getListNotificationsQueryKey();
  const { data, error, isLoading, refetch } = useListNotifications({
    query: { queryKey: key, refetchInterval: 15000, refetchOnMount: 'always' },
  });
  const setRead = useSetNotificationRead();
  const markAll = useMarkAllNotificationsRead();
  const respond = useRespondContactInvitation();
  const [respondingId, setRespondingId] = useState<number | null>(null);
  const [pendingIds, setPendingIds] = useState<number[]>([]);
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => { setOpen(false); }, [loc]);
  useEffect(() => { if (!open) setShown(PAGE); }, [open]);

  const list = data ?? [];
  const unread = list.filter((n) => !n.isRead).length;
  const visible = list.slice(0, shown);
  const anyPending = pendingIds.length > 0;

  const fail = (msg: string) => {
    setActionError(msg);
    toast({ title: 'Notification update failed', description: msg, variant: 'destructive' });
  };

  const apply = async (id: number, isRead: boolean) => {
    if (markAll.isPending || pendingIds.includes(id)) return;
    setActionError(null);
    setPendingIds((p) => [...p, id]);
    try {
      // Per-call promises survive navigation and concurrent mutations. Observer
      // callbacks from mutate() can be skipped when another call replaces them.
      const n = await setRead.mutateAsync({ id, data: { isRead } });
      qc.setQueryData<Notification[]>(key, (old) => old?.map((o) => (o.id === n.id ? n : o)));
      qc.invalidateQueries({ queryKey: key });
    } catch (e) {
      fail(errMessage(e, 'Could not update notification.'));
    } finally {
      setPendingIds((p) => p.filter((x) => x !== id));
    }
  };

  const answer = async (n: Notification, decision: 'accepted' | 'declined') => {
    if (n.invitationId == null || respondingId != null) return;
    setActionError(null);
    setRespondingId(n.id);
    try {
      await respond.mutateAsync({ id: n.invitationId, data: { decision } });
      qc.setQueryData<Notification[]>(key, (old) => old?.map((o) => (o.id === n.id ? { ...o, invitationStatus: decision, isRead: true } : o)));
      qc.invalidateQueries({ queryKey: key });
      // Event detail pages show accepted contacts; refresh any cached event.
      qc.invalidateQueries({ predicate: (q) => typeof q.queryKey[0] === 'string' && (q.queryKey[0] as string).startsWith('/api/events') });
      toast({ title: decision === 'accepted' ? 'You are now a point of contact' : 'Invitation declined', description: decision === 'accepted' ? 'Your name appears on the event. This grants no organiser rights.' : undefined });
    } catch (e) {
      fail(errMessage(e, 'Could not respond to the invitation.'));
      qc.invalidateQueries({ queryKey: key });
    } finally {
      setRespondingId(null);
    }
  };

  const readAll = () => {
    setActionError(null);
    markAll.mutate(undefined, {
      onSuccess: (rows) => { qc.setQueryData(key, rows); qc.invalidateQueries({ queryKey: key }); },
      onError: (e) => fail(errMessage(e, 'Could not mark all read.')),
    });
  };

  return (
    <PopoverPrimitive.Root open={open} onOpenChange={setOpen}>
      <PopoverPrimitive.Trigger asChild>
        <button type="button" aria-label={`Notifications, ${unread} unread`}
          className={`relative h-9 w-9 flex items-center justify-center border snap ${open ? 'bg-[#111] text-[#f6f5f0] border-[#111]' : 'border-[#d8d6d0] hover:bg-[#111] hover:text-[#f6f5f0] hover:border-[#111]'}`}
          data-testid="button-notifications">
          <Bell size={15} />
          {unread > 0 && (
            <span className="absolute -top-2 -right-2 min-w-[18px] h-[18px] px-1 bg-[#ff3b00] text-white mono text-[10px] font-bold flex items-center justify-center" data-testid="text-unread-count">
              {unread > 99 ? '99+' : unread}
            </span>
          )}
        </button>
      </PopoverPrimitive.Trigger>
      <PopoverPrimitive.Portal>
        <PopoverPrimitive.Content align="end" side="bottom" sideOffset={8} collisionPadding={12} aria-label="Notifications"
          className="z-50 w-[min(380px,calc(100vw-24px))] border border-[#111] bg-white outline-none snap-in flex flex-col max-h-[min(70dvh,var(--radix-popover-content-available-height))]"
          data-testid="panel-notifications">
          <div className="bg-[#111] text-[#f6f5f0] h-10 px-4 flex items-center justify-between mono text-[11px] tracking-[0.1em] shrink-0">
            <span>INBOX / <span className="text-[#ff3b00]">{String(unread).padStart(2, '0')} UNREAD</span></span>
            <button type="button" onClick={readAll} disabled={unread === 0 || markAll.isPending || anyPending}
              className="underline-offset-4 hover:underline disabled:opacity-40 disabled:no-underline" data-testid="button-mark-all-read">
              {markAll.isPending ? 'MARKING' : 'MARK ALL READ'}
            </button>
          </div>
          <p className="px-4 py-2 border-b border-[#d8d6d0] mono text-[10px] tracking-[0.06em] text-[#52524e] shrink-0">
            IN-APP ONLY. PRIVATE TO YOU. NO EMAIL OR PUSH IS SENT.
          </p>
          {actionError && (
            <div role="alert" className="px-4 py-2 border-b border-[#d9232e] bg-[#fbeeee] text-[13px] text-[#8e1219] flex justify-between gap-3 shrink-0" data-testid="text-notif-action-error">
              <span>{actionError}</span>
              <button type="button" className="mono text-[10px] underline" onClick={() => setActionError(null)} data-testid="button-dismiss-notif-error">DISMISS</button>
            </div>
          )}
          <div className="overflow-y-auto min-h-0">
            {isLoading && (
              <div aria-busy="true">{[0, 1, 2].map((i) => <div key={i} className="h-16 m-3 skeleton-bar" />)}</div>
            )}
            {error && (
              <div className="p-4" role="alert">
                <div className="mono text-[11px] text-[#d9232e] tracking-[0.08em]">FAULT / INBOX UNAVAILABLE</div>
                <p className="text-[13px] text-[#3a3a37] mt-1">{errMessage(error, 'Could not load notifications.')}</p>
                <button type="button" onClick={() => refetch()} className="btn btn-line btn-sm mt-3" data-testid="button-notif-retry">Retry</button>
              </div>
            )}
            {data && list.length === 0 && (
              <div className="p-6" data-testid="text-notif-empty">
                <div className="mono text-[11px] text-[#ff3b00] tracking-[0.1em]">NO SIGNALS</div>
                <p className="text-[15px] font-bold tracking-tight mt-2">Nothing yet.</p>
                <p className="text-[13px] text-[#52524e] mt-1">Event review decisions, team requests and contact invitations will appear here.</p>
              </div>
            )}
            {visible.map((n) => {
              const busy = pendingIds.includes(n.id) || markAll.isPending;
              return (
                <div key={n.id} className={`relative border-b border-[#d8d6d0] ${n.isRead ? '' : 'bg-[#fff6f2]'}`} data-testid={`row-notification-${n.id}`}>
                  {!n.isRead && <span className="absolute left-0 top-0 bottom-0 w-1 bg-[#ff3b00]" aria-hidden />}
                  <Link href={n.href} onClick={() => { if (!n.isRead) apply(n.id, true); }}
                    className="block px-4 pt-3 pb-1 hover:bg-[#f6f5f0] snap" data-testid={`link-notification-${n.id}`}>
                    <div className="flex items-center justify-between gap-3 mono text-[10px] tracking-[0.08em] text-[#52524e]">
                      <span className={n.isRead ? '' : 'text-[#ff3b00]'}>{KIND_LABEL[n.kind] ?? n.kind}</span>
                      <span>{fmtDate(n.createdAt)} {fmtTime(n.createdAt)}</span>
                    </div>
                    <div className={`text-[14px] mt-1 leading-snug ${n.isRead ? 'font-medium' : 'font-bold'}`}>{n.title}</div>
                    <div className={`text-[13px] text-[#3a3a37] mt-0.5 ${n.kind === 'travel_match' || n.kind === 'travel_link_request' ? 'break-words' : 'line-clamp-2'}`}>{n.body}</div>
                  </Link>
                  {n.kind === 'poc_invitation' && n.invitationId != null && (
                    <div className="px-4 pt-1 flex flex-wrap items-center gap-2" data-testid={`panel-invitation-${n.id}`}>
                      {n.invitationStatus === 'pending' ? (
                        <>
                          <button type="button" onClick={() => answer(n, 'accepted')} disabled={respondingId != null}
                            className="mono text-[10px] tracking-[0.08em] px-3 h-7 bg-[#008a4b] text-white border border-[#008a4b] hover:bg-[#111] hover:border-[#111] snap disabled:opacity-40" data-testid={`button-accept-invitation-${n.id}`}>
                            {respondingId === n.id ? 'SAVING' : 'ACCEPT'}
                          </button>
                          <button type="button" onClick={() => answer(n, 'declined')} disabled={respondingId != null}
                            className="mono text-[10px] tracking-[0.08em] px-3 h-7 border border-[#d9232e] text-[#d9232e] hover:bg-[#d9232e] hover:text-white snap disabled:opacity-40" data-testid={`button-decline-invitation-${n.id}`}>
                            DECLINE
                          </button>
                        </>
                      ) : n.invitationStatus ? (
                        <span className={`mono text-[10px] tracking-[0.08em] px-2 h-6 inline-flex items-center uppercase ${n.invitationStatus === 'accepted' ? 'bg-[#008a4b] text-white' : 'bg-[#111] text-[#f6f5f0]'}`} data-testid={`status-invitation-${n.id}`}>{n.invitationStatus}</span>
                      ) : null}
                    </div>
                  )}
                  <div className="px-4 pb-3 pt-1">
                    <button type="button" onClick={() => apply(n.id, !n.isRead)} disabled={busy}
                      aria-label={n.isRead ? `Mark "${n.title}" as unread` : `Mark "${n.title}" as read`}
                      className="mono text-[10px] tracking-[0.08em] border border-[#d8d6d0] px-2 h-6 hover:bg-[#111] hover:text-[#f6f5f0] hover:border-[#111] snap disabled:opacity-40"
                      data-testid={`button-toggle-read-${n.id}`}>
                      {pendingIds.includes(n.id) ? 'UPDATING' : n.isRead ? 'MARK UNREAD' : 'MARK READ'}
                    </button>
                  </div>
                </div>
              );
            })}
            {list.length > shown && (
              <button type="button" onClick={() => setShown((s) => s + PAGE)}
                className="w-full h-11 mono text-[11px] tracking-[0.08em] cell-invert" data-testid="button-notif-show-more">
                SHOW MORE ({list.length - shown} OLDER)
              </button>
            )}
          </div>
        </PopoverPrimitive.Content>
      </PopoverPrimitive.Portal>
    </PopoverPrimitive.Root>
  );
}
