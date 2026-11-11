import type { QueryClient } from '@tanstack/react-query';
import {
  getGetTravelOptionsQueryKey, getListTravelRoutesQueryKey,
} from '@workspace/api-client-react';
import type { Member, TravelKind, TravelRoute, TravelRouteInput } from '@workspace/api-client-react';

export const KIND_LABEL: Record<TravelKind, string> = { ride_needed: 'Ride needed', ride_offered: 'Ride offered' };
export const SEAT_LABEL: Record<TravelKind, string> = { ride_needed: 'seats sought', ride_offered: 'seats available' };

/** Admins (including founding admins without invite provenance) may always use Travel. */
export function travelAllowed(me: Member) { return me.role === 'admin' || me.joinedViaCode; }

export function nowISTStamp() {
  const f = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date());
  const g = (t: string) => f.find((p) => p.type === t)?.value ?? '00';
  return `${g('year')}-${g('month')}-${g('day')}T${g('hour')}:${g('minute')}`;
}
export function isDeparted(date: string, time: string) { return `${date}T${time}` <= nowISTStamp(); }

export function fmtInr(n: number) {
  return new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 }).format(n);
}
export function fmtDiff(m: number) {
  const a = Math.abs(m);
  if (a === 0) return 'same departure time';
  const s = a >= 60 ? `${Math.floor(a / 60)}h ${a % 60 ? `${a % 60}m` : ''}`.trim() : `${a}m`;
  return `${s} ${m < 0 ? 'earlier' : 'later'}`;
}

export type RouteForm = { origin: string; destination: string; travelDate: string; travelTime: string; type: TravelKind; seats: string; budget: string; eventKey: string };
export const EMPTY_ROUTE: RouteForm = { origin: '', destination: '', travelDate: '', travelTime: '', type: 'ride_needed', seats: '1', budget: '0', eventKey: '' };
export function routeToForm(r: TravelRoute): RouteForm {
  return { origin: r.origin, destination: r.destination, travelDate: r.travelDate, travelTime: r.travelTime, type: r.type, seats: String(r.seatsAvailable), budget: String(r.budgetInr), eventKey: r.event?.key ?? '' };
}
export type RouteErrors = Partial<Record<keyof RouteForm, string>>;

export function validateRoute(f: RouteForm): { errors: RouteErrors; input: TravelRouteInput | null } {
  const e: RouteErrors = {};
  const o = f.origin.trim(), d = f.destination.trim();
  if (o.length < 2 || o.length > 200) e.origin = 'Origin must be 2 to 200 characters.';
  if (d.length < 2 || d.length > 200) e.destination = 'Destination must be 2 to 200 characters.';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(f.travelDate)) e.travelDate = 'Pick a travel date.';
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(f.travelTime)) e.travelTime = 'Pick a departure time (IST).';
  if (!e.travelDate && !e.travelTime && isDeparted(f.travelDate, f.travelTime)) e.travelTime = 'Departure must be in the future (IST).';
  if (!/^\d+$/.test(f.seats.trim()) || Number(f.seats) < 1 || Number(f.seats) > 100) e.seats = 'Whole seats from 1 to 100.';
  const b = f.budget.trim();
  if (!/^\d+(\.\d{1,2})?$/.test(b) || Number(b) > 1_000_000) e.budget = 'Rupees from 0 to 10,00,000, at most 2 decimals.';
  if (Object.keys(e).length) return { errors: e, input: null };
  return { errors: e, input: { origin: o, destination: d, travelDate: f.travelDate, travelTime: f.travelTime, type: f.type, seatsAvailable: Number(f.seats), budgetInr: Number(b), eventKey: f.eventKey || null } };
}

export function invalidateTravel(qc: QueryClient) {
  qc.invalidateQueries({ queryKey: getListTravelRoutesQueryKey() });
  qc.invalidateQueries({ queryKey: getGetTravelOptionsQueryKey() });
  qc.invalidateQueries({ predicate: (q) => typeof q.queryKey[0] === 'string' && (q.queryKey[0] as string).startsWith('/api/travel/routes/') });
}
