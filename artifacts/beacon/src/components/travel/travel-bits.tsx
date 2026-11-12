import { Link } from 'wouter';
import { ArrowRight, Lock, ShieldAlert } from 'lucide-react';
import type { TravelKind, TravelMatch, TravelRoute } from '@workspace/api-client-react';
import { fmtEventDate } from '@/lib/events';
import { KIND_LABEL, SEAT_LABEL, fmtDiff, fmtInr, isDeparted } from '@/lib/travel';

export function KindTag({ type }: { type: TravelKind }) {
  const offered = type === 'ride_offered';
  return <span className={`mono text-[10.5px] tracking-[0.08em] px-2 py-1 border ${offered ? 'bg-[#111] text-[#f6f5f0] border-[#111]' : 'bg-[#fff1eb] text-[#c42d00] border-[#ff3b00]'}`} data-testid={`tag-kind-${type}`}>{KIND_LABEL[type].toUpperCase()}</span>;
}

export function TravelGate() {
  return (
    <div className="px-5 md:px-10 py-14">
      <div className="max-w-xl border border-[#111] bg-white" data-testid="panel-travel-restricted">
        <div className="bg-[#e5a000] mono text-[11px] tracking-[0.1em] px-4 py-2 flex items-center gap-2"><Lock size={12} /> RESTRICTED / CODE-ADMITTED MEMBERS + ADMINS</div>
        <div className="p-6">
          <p className="text-[20px] font-bold tracking-tight">Travel is open to code-admitted members and admins.</p>
          <p className="text-[15px] text-[#3a3a37] mt-2">Your membership was created without an invite code and you are not an admin, so the travel board stays closed to you. This keeps trip details inside the verified campus roster.</p>
          <Link href="/workspace" className="btn btn-line btn-sm mt-5" data-testid="link-travel-back-overview">Back to overview</Link>
        </div>
      </div>
    </div>
  );
}

export function CoordinationNote() {
  return (
    <div className="flex gap-3 border-l-4 border-[#e5a000] bg-[#fdf6e3] px-4 py-3 text-[13.5px] text-[#3a3a37]" data-testid="note-coordination">
      <ShieldAlert size={16} className="shrink-0 mt-0.5" />
      <span>Travel posts are coordination only. A matching trip sends both posters an in-app alert with each other's email and an option to request linking rides. Nothing here reserves a seat, registers you for an event, or handles payment; confirm details directly.</span>
    </div>
  );
}

export function Ticket({ date, time }: { date: string; time: string }) {
  const [y, m, d] = date.split('-');
  const mon = new Date(Number(y), Number(m) - 1, Number(d)).toLocaleString('en-IN', { month: 'short' }).toUpperCase();
  return (
    <div className="w-[76px] shrink-0 border border-[#111] bg-[#f6f5f0] text-center">
      <div className="mono text-[10px] tracking-[0.1em] bg-[#111] text-[#f6f5f0] py-0.5">{mon}</div>
      <div className="text-[28px] font-extrabold leading-none pt-1.5 tracking-[-0.04em]">{d}</div>
      <div className="mono text-[11px] pb-1.5 pt-1">{time} IST</div>
    </div>
  );
}

export function Leg({ origin, destination, big = false }: { origin: string; destination: string; big?: boolean }) {
  return (
    <div className={`flex flex-wrap items-center gap-x-3 gap-y-1 font-bold tracking-[-0.03em] ${big ? 'text-[30px] md:text-[48px] leading-[0.95]' : 'text-[18px]'}`}>
      <span className="break-words min-w-0 max-w-full">{origin}</span>
      <span className="flex items-center gap-1 text-[#ff3b00]"><span className={`h-px bg-[#ff3b00] ${big ? 'w-12' : 'w-6'}`} /><ArrowRight size={big ? 22 : 15} /></span>
      <span className="break-words min-w-0 max-w-full">{destination}</span>
    </div>
  );
}

export function RouteRow({ r, meId }: { r: TravelRoute; meId: number }) {
  const gone = isDeparted(r.travelDate, r.travelTime);
  return (
    <Link href={`/workspace/travel/${r.id}`} className={`flex gap-4 md:gap-6 items-center px-5 md:px-10 py-5 border-b border-[#d8d6d0] hover:bg-white snap ${gone ? 'opacity-60' : ''}`} data-testid={`row-route-${r.id}`}>
      <Ticket date={r.travelDate} time={r.travelTime} />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2 mb-2"><KindTag type={r.type} />{r.creatorId === meId && <span className="mono text-[10.5px] px-2 py-1 border border-[#111]">YOURS</span>}{gone && <span className="mono text-[10.5px] px-2 py-1 border border-[#9a9890] text-[#52524e]">DEPARTED</span>}</div>
        <Leg origin={r.origin} destination={r.destination} />
        <div className="mono text-[11px] text-[#52524e] mt-2 flex flex-wrap gap-x-4 gap-y-1">
          <span>{r.creatorName}</span><span>{r.seatsAvailable} {SEAT_LABEL[r.type]}</span><span>{fmtInr(r.budgetInr)}</span>
          {r.event && r.eventAvailable && <span className="text-[#111]">FOR {r.event.title}</span>}
          {r.matches.length > 0 && <span className="text-[#ff3b00]">{r.matches.length} MATCH{r.matches.length > 1 ? 'ES' : ''}</span>}
        </div>
      </div>
      <ArrowRight size={16} className="hidden md:block shrink-0" />
    </Link>
  );
}

export function MatchList({ matches, destination, date, canRequest, routeOwnerId, meId, requestingId, requestedIds, onRequest }: {
  matches: TravelMatch[]; destination: string; date: string; canRequest: boolean; routeOwnerId: number; meId: number;
  requestingId: number | null; requestedIds: number[]; onRequest: (matchId: number) => void;
}) {
  if (!matches.length) return <p className="px-5 md:px-10 py-6 text-[14px] text-[#52524e]" data-testid="text-no-matches">No other trips head to {destination} on {fmtEventDate(date)} within two hours of this departure yet. The list refreshes as members post.</p>;
  return (
    <div>
      {matches.map((m) => (
        <div key={m.id} className="border-b border-[#d8d6d0]">
          <Link href={`/workspace/travel/${m.id}`} className="flex gap-4 items-center px-5 md:px-10 py-4 hover:bg-white snap" data-testid={`row-match-${m.id}`}>
            <Ticket date={m.travelDate} time={m.travelTime} />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2 mb-1.5"><KindTag type={m.type} /><span className="mono text-[11px] text-[#52524e]">{m.creatorName}</span></div>
              <Leg origin={m.origin} destination={m.destination} />
              <div className="mono text-[11px] text-[#ff3b00] mt-1.5" data-testid={`text-match-reason-${m.id}`}>SAME DESTINATION + DATE / {fmtDiff(m.timeDifferenceMinutes).toUpperCase()}</div>
              <div className="mono text-[11px] text-[#52524e] mt-1">{m.seatsAvailable} {SEAT_LABEL[m.type]} / {fmtInr(m.budgetInr)}</div>
            </div>
            <ArrowRight size={16} className="shrink-0" />
          </Link>
          {canRequest && m.creatorId !== routeOwnerId && m.creatorId !== meId && (
            <div className="px-5 md:px-10 pb-4">
              <button type="button" onClick={() => onRequest(m.id)} disabled={requestingId !== null || requestedIds.includes(m.id)}
                className="btn btn-line btn-sm disabled:opacity-50" data-testid={`button-request-ride-link-${m.id}`}>
                {requestingId === m.id ? 'Sending request…' : requestedIds.includes(m.id) ? 'Request sent' : 'Request to link rides'}
              </button>
            </div>
          )}
        </div>
      ))}
      <p className="px-5 md:px-10 py-3 mono text-[10.5px] text-[#9a9890]">A match is a suggestion, not a guaranteed ride.</p>
    </div>
  );
}
