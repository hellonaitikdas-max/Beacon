import { useEffect } from 'react';
import type { QueryClient } from '@tanstack/react-query';
import {
  getGetEventQueryKey,
  getGetEventSummaryQueryKey,
  getListEventsQueryKey,
  getListMyEventsQueryKey,
  getListReviewEventsQueryKey,
  getListSavedEventsQueryKey,
  getListMyRegistrationsQueryKey,
  getGetEventRegistrationQueryKey,
  getGetEventParticipantsQueryKey,
  getListTeamsQueryKey,
  getListVenueConflictsQueryKey,
  getListExternalBoardQueryKey,
  getListNotificationsQueryKey,
} from '@workspace/api-client-react';
import type { CampusEvent, ContactMember, EventCategory, EventInput, EventInputParticipationType, EventStatus, Role } from '@workspace/api-client-react';

export const TZ = 'Asia/Kolkata';

export const CATEGORY_LABEL: Record<EventCategory, string> = {
  hackathon: 'Hackathon',
  competition: 'Competition',
  workshop: 'Workshop',
  seminar: 'Seminar',
  cultural: 'Cultural',
  sports: 'Sports',
  other: 'Other',
};
export const CATEGORIES = Object.keys(CATEGORY_LABEL) as EventCategory[];

export const STATUS_LABEL: Record<EventStatus, string> = {
  pending: 'Pending review',
  approved: 'Approved',
  rejected: 'Rejected',
  changes_requested: 'Changes requested',
};
export const STATUS_STYLE: Record<EventStatus, string> = {
  pending: 'bg-[#e5a000] text-[#111]',
  approved: 'bg-[#008a4b] text-white',
  rejected: 'bg-[#d9232e] text-white',
  changes_requested: 'bg-[#0047ff] text-white',
};

export type ParticipationType = EventInputParticipationType;
export const PARTICIPATION_TYPES: ParticipationType[] = ['individual', 'team', 'volunteer'];
export const PARTICIPATION_LABEL: Record<ParticipationType, string> = { individual: 'Individual', team: 'Team', volunteer: 'Volunteer' };

/** Human description of how people take part, e.g. for detail rows and review cards. */
export function participationText(e: Pick<CampusEvent, 'participationType' | 'minTeamSize' | 'maxTeamSize'>, upper = false) {
  const t = e.participationType === 'team'
    ? `Team, ${e.minTeamSize}–${e.maxTeamSize} including leader`
    : e.participationType === 'volunteer' ? 'Volunteer sign-up (individual)' : 'Individual';
  return upper ? t.toUpperCase() : t;
}

export function canOrganise(role: Role | undefined | null) {
  return role === 'organiser' || role === 'faculty' || role === 'admin';
}

export function useTitle(title: string) {
  useEffect(() => {
    const prev = document.title;
    document.title = `${title} — Beacon`;
    return () => {
      document.title = prev;
    };
  }, [title]);
}

function parts(d: Date) {
  const f = new Intl.DateTimeFormat('en-GB', {
    timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(d);
  const g = (t: string) => f.find((p) => p.type === t)?.value ?? '00';
  return { y: g('year'), m: g('month'), d: g('day'), h: g('hour'), mi: g('minute') };
}

/** Today's date in IST as YYYY-MM-DD */
export function todayIST() {
  const p = parts(new Date());
  return `${p.y}-${p.m}-${p.d}`;
}

/** ISO timestamp -> datetime-local value in IST */
export function isoToLocalIST(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const p = parts(d);
  return `${p.y}-${p.m}-${p.d}T${p.h}:${p.mi}`;
}

/** datetime-local value (interpreted as IST) -> ISO with +05:30 */
export function localISTToIso(v: string) {
  return `${v.length === 16 ? `${v}:00` : v}+05:30`;
}

export function fmtTimestampIST(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  const p = parts(d);
  return `${p.y}.${p.m}.${p.d} ${p.h}:${p.mi} IST`;
}

const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
const DAYS = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
export function dateParts(ymd: string) {
  const [y, m, d] = ymd.split('-').map(Number);
  const dow = new Date(Date.UTC(y, (m || 1) - 1, d || 1)).getUTCDay();
  return { day: String(d).padStart(2, '0'), month: MONTHS[(m || 1) - 1] ?? '', year: String(y), dow: DAYS[dow] ?? '' };
}
export function fmtEventDate(ymd: string) {
  const p = dateParts(ymd);
  return `${p.dow} ${p.day} ${p.month} ${p.year}`;
}

export type EventFormState = {
  title: string;
  description: string;
  category: EventCategory | '';
  customCategory: string;
  date: string;
  startTime: string;
  endTime: string;
  venue: string;
  deadline: string;
  participationType: ParticipationType;
  minTeamSize: string;
  maxTeamSize: string;
  venueId: number | null;
  pocs: ContactMember[];
};

export const EMPTY_FORM: EventFormState = {
  title: '', description: '', category: '', customCategory: '', date: '', startTime: '', endTime: '', venue: '', deadline: '',
  participationType: 'individual', minTeamSize: '', maxTeamSize: '', venueId: null, pocs: [],
};

export function eventToForm(e: CampusEvent): EventFormState {
  return {
    title: e.title, description: e.description, category: e.category, customCategory: e.customCategory ?? '', date: e.date, startTime: e.startTime,
    endTime: e.endTime, venue: e.venue, deadline: isoToLocalIST(e.registrationDeadline),
    participationType: e.participationType, minTeamSize: e.minTeamSize == null ? '' : String(e.minTeamSize), maxTeamSize: e.maxTeamSize == null ? '' : String(e.maxTeamSize),
    venueId: e.venueId ?? null,
    pocs: (e.contacts ?? []).filter((c) => c.status !== 'declined').map((c) => ({ id: c.memberId, name: c.name })),
  };
}

export type FormErrors = Partial<Record<keyof EventFormState, string>>;

export function validateEvent(f: EventFormState): { errors: FormErrors; input: EventInput | null } {
  const e: FormErrors = {};
  const title = f.title.trim();
  const description = f.description.trim();
  const venue = f.venue.trim();
  const customCategory = f.customCategory.trim();
  const onlineVenue = f.venueId === null && venue.toLocaleLowerCase() === 'online';
  if (title.length < 3 || title.length > 180) e.title = 'Title must be 3 to 180 characters.';
  if (description.length < 10 || description.length > 10000) e.description = 'Description must be 10 to 10,000 characters.';
  if (!f.category) e.category = 'Pick a category.';
  if (f.category === 'other' && (customCategory.length < 2 || customCategory.length > 80)) e.customCategory = 'Enter a category name between 2 and 80 characters.';
  if (f.venueId == null && !onlineVenue) e.venue = 'Pick an active campus venue or choose Online.';
  else if (venue.length < 2 || venue.length > 300) e.venue = 'Venue must be 2 to 300 characters.';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(f.date)) e.date = 'Pick the event date.';
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(f.startTime)) e.startTime = 'Set a start time.';
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(f.endTime)) e.endTime = 'Set an end time.';
  if (!e.startTime && !e.endTime && f.endTime <= f.startTime) e.endTime = 'End must be after start on the same day.';
  const now = Date.now();
  let start = NaN;
  if (!e.date && !e.startTime) {
    start = Date.parse(`${f.date}T${f.startTime}:00+05:30`);
    if (!(start > now)) e.date = 'Event must start in the future (IST).';
  }
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(f.deadline)) e.deadline = 'Set a registration deadline.';
  else {
    const dl = Date.parse(localISTToIso(f.deadline.slice(0, 16)));
    if (!(dl > now)) e.deadline = 'Deadline must be in the future.';
    else if (!Number.isNaN(start) && dl > start) e.deadline = 'Deadline must be on or before the event start.';
  }
  let minTeamSize: number | null = null, maxTeamSize: number | null = null;
  if (f.participationType === 'team') {
    const n = Number(f.maxTeamSize);
    if (!Number.isInteger(n) || n < 2 || n > 100) e.maxTeamSize = 'Team size must be a whole number from 2 to 100.';
    else maxTeamSize = n;
    const minimum = Number(f.minTeamSize);
    if (!Number.isInteger(minimum) || minimum < 1 || minimum > 100) e.minTeamSize = 'Minimum must be a whole number from 1 to 100.';
    else if (maxTeamSize !== null && minimum > maxTeamSize) e.minTeamSize = 'Minimum cannot exceed the maximum team size.';
    else minTeamSize = minimum;
  }
  if (Object.keys(e).length) return { errors: e, input: null };
  return {
    errors: e,
    input: {
      title, description, category: f.category as EventCategory, customCategory: f.category === 'other' ? customCategory : null,
      date: f.date, startTime: f.startTime, endTime: f.endTime,
      venue, registrationDeadline: localISTToIso(f.deadline.slice(0, 16)), participationType: f.participationType, minTeamSize, maxTeamSize,
      venueId: f.venueId, pocMemberIds: f.pocs.map((c) => c.id),
    },
  };
}

export function invalidateEvents(qc: QueryClient, id?: number) {
  qc.invalidateQueries({ queryKey: getListNotificationsQueryKey() });
  qc.invalidateQueries({ queryKey: getListTeamsQueryKey() });
  qc.invalidateQueries({ predicate: (q) => typeof q.queryKey[0] === 'string' && q.queryKey[0].startsWith('/api/teams/') });
  qc.invalidateQueries({ queryKey: getListEventsQueryKey() });
  qc.invalidateQueries({ queryKey: getListMyEventsQueryKey() });
  qc.invalidateQueries({ queryKey: getListReviewEventsQueryKey() });
  qc.invalidateQueries({ queryKey: getGetEventSummaryQueryKey() });
  qc.invalidateQueries({ queryKey: getListSavedEventsQueryKey() });
  qc.invalidateQueries({ queryKey: getListMyRegistrationsQueryKey() });
  qc.invalidateQueries({ queryKey: getListVenueConflictsQueryKey() });
  qc.invalidateQueries({ queryKey: getListExternalBoardQueryKey() });
  if (id != null) {
    qc.invalidateQueries({ queryKey: getGetEventQueryKey(id) });
    qc.invalidateQueries({ queryKey: getGetEventRegistrationQueryKey(id) });
    qc.invalidateQueries({ queryKey: getGetEventParticipantsQueryKey(id) });
  }
}
