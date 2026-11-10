import { Link } from 'wouter';
import { Link2, Unlink } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { useLinkTravelTeam, useUnlinkTravelTeam } from '@workspace/api-client-react';
import type { Member, TravelOptions, TravelRoute } from '@workspace/api-client-react';
import { useToast } from '@/hooks/use-toast';
import { errMessage } from '@/lib/beacon';
import { invalidateTravel, isDeparted } from '@/lib/travel';

export function TeamLinks({ r, me, options }: { r: TravelRoute; me: Member; options?: TravelOptions }) {
  const qc = useQueryClient();
  const { toast } = useToast();
  const link = useLinkTravelTeam();
  const unlink = useUnlinkTravelTeam();
  const busy = link.isPending || unlink.isPending;
  const departed = isDeparted(r.travelDate, r.travelTime);
  const linkedIds = new Set(r.linkedTeams.map((t) => t.id));
  const linkable = r.event && r.eventAvailable && !departed ? (options?.teams ?? []).filter((t) => t.eventKey === r.event!.key && !linkedIds.has(t.id)) : [];
  const done = (msg: string) => ({
    onSuccess: () => { invalidateTravel(qc); toast({ title: msg }); },
    onError: (e: unknown) => { invalidateTravel(qc); toast({ title: 'Could not update team link', description: errMessage(e), variant: 'destructive' }); },
  });

  return (
    <div>
      {r.linkedTeams.length ? r.linkedTeams.map((t) => (
        <div key={t.id} className="flex items-center gap-3 px-5 md:px-10 py-4 border-b border-[#d8d6d0]" data-testid={`row-linked-team-${t.id}`}>
          <Link href={`/workspace/teams/${t.id}`} className="font-semibold underline underline-offset-4 hover:text-[#ff3b00] flex-1 min-w-0 truncate">{t.name}</Link>
          {t.leaderId === me.id && (
            <button className="btn btn-line btn-sm" disabled={busy} onClick={() => unlink.mutate({ id: r.id, teamId: t.id }, done('Team unlinked'))} data-testid={`button-unlink-team-${t.id}`}><Unlink size={13} /> Unlink</button>
          )}
        </div>
      )) : <p className="px-5 md:px-10 py-5 text-[14px] text-[#52524e]">No teams linked.</p>}
      <div className="px-5 md:px-10 py-5">
        {!r.event ? <p className="text-[13.5px] text-[#52524e]">Teams can link only when this trip names an event.</p>
          : departed ? <p className="text-[13.5px] text-[#52524e]">This trip has departed. Leaders can remove existing links, but cannot link new teams.</p>
          : !r.eventAvailable ? <p className="text-[13.5px] text-[#52524e]" data-testid="text-event-unavailable-links">The linked event is no longer available, so no new teams can link. Existing links can still be removed by their leaders.</p>
          : linkable.length ? (
            <div className="flex flex-wrap gap-2">
              {linkable.map((t) => (
                <button key={t.id} className="btn btn-ink btn-sm" disabled={busy} onClick={() => link.mutate({ id: r.id, teamId: t.id }, done('Team linked'))} data-testid={`button-link-team-${t.id}`}><Link2 size={13} /> Link {t.name}</button>
              ))}
            </div>
          ) : <p className="text-[13.5px] text-[#52524e]">You lead no unlinked team for this event. Only team leaders can link their own teams.</p>}
        <p className="mono text-[10.5px] text-[#9a9890] mt-3">Linking signals your team travels this way. It is not a seat reservation, event registration or payment.</p>
      </div>
    </div>
  );
}
