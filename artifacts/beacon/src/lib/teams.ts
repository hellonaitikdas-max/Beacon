import type { QueryClient } from '@tanstack/react-query';
import {
  getGetEventRegistrationQueryKey, getGetRecruitmentTeamQueryKey, getListMyTeamApplicationsQueryKey, getListTeamsQueryKey, getListExternalBoardQueryKey,
} from '@workspace/api-client-react';
import type { ExternalEventInput, TeamPositionInput } from '@workspace/api-client-react';

export const EXTERNAL_LABEL = 'EXTERNAL — NOT FACULTY APPROVED';

export function teamSizeIssue(size: number, minimum: number | null, maximum: number | null): string | null {
  if (minimum !== null && size < minimum) {
    const missing = minimum - size;
    return `${missing} more accepted member${missing === 1 ? '' : 's'} needed (${size}/${minimum} minimum, including leader).`;
  }
  if (maximum !== null && size > maximum) return `Roster of ${size} exceeds the maximum of ${maximum}, including leader.`;
  return null;
}

export function invalidateTeams(qc: QueryClient, teamId?: number, eventId?: number | null) {
  qc.invalidateQueries({ queryKey: getListTeamsQueryKey() });
  qc.invalidateQueries({ queryKey: getListExternalBoardQueryKey() });
  qc.invalidateQueries({ queryKey: getListMyTeamApplicationsQueryKey() });
  if (teamId) qc.invalidateQueries({ queryKey: getGetRecruitmentTeamQueryKey(teamId) });
  if (eventId) qc.invalidateQueries({ queryKey: getGetEventRegistrationQueryKey(eventId) });
}

export function safeHref(url: string): string | null {
  try {
    const u = new URL(url);
    return u.protocol === 'http:' || u.protocol === 'https:' ? u.toString() : null;
  } catch { return null; }
}

export type PositionDraft = { roleTitle: string; skillsRequired: string; spotsTotal: string };
export const EMPTY_POSITION: PositionDraft = { roleTitle: '', skillsRequired: '', spotsTotal: '1' };

export function validatePosition(p: PositionDraft): { error: string | null; input: TeamPositionInput | null } {
  const roleTitle = p.roleTitle.trim();
  const skillsRequired = p.skillsRequired.trim();
  const n = Number(p.spotsTotal);
  if (roleTitle.length < 2 || roleTitle.length > 100) return { error: 'Role title must be 2–100 characters.', input: null };
  if (skillsRequired.length > 500) return { error: 'Skills must be 500 characters or fewer.', input: null };
  if (!Number.isInteger(n) || n < 1 || n > 99) return { error: 'Spots must be a whole number from 1 to 99.', input: null };
  return { error: null, input: { roleTitle, skillsRequired, spotsTotal: n } };
}

export type ExternalDraft = { eventName: string; eventDate: string; externalLink: string; description: string; location: string };
export const EMPTY_EXTERNAL: ExternalDraft = { eventName: '', eventDate: '', externalLink: '', description: '', location: '' };

export function externalInput(x: ExternalDraft): ExternalEventInput {
  return { eventName: x.eventName.trim(), eventDate: x.eventDate, externalLink: x.externalLink.trim(), description: x.description.trim(), location: x.location.trim() };
}

export function invalidateExternalBoard(qc: QueryClient) {
  qc.invalidateQueries({ queryKey: getListExternalBoardQueryKey() });
  qc.invalidateQueries({ queryKey: getListTeamsQueryKey() });
}

export function validateExternal(x: ExternalDraft): string | null {
  const n = x.eventName.trim();
  if (n.length < 2 || n.length > 200) return 'External event name must be 2–200 characters.';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(x.eventDate)) return 'Set the external event date.';
  const l = x.externalLink.trim();
  if (l.length < 8 || l.length > 2000 || !safeHref(l)) return 'Official link must be a full http(s) URL.';
  const d = x.description.trim();
  if (d.length < 10 || d.length > 5000) return 'Describe the external event in 10 to 5000 characters.';
  const loc = x.location.trim();
  if (loc.length < 2 || loc.length > 300) return 'Location or destination must be 2 to 300 characters.';
  return null;
}

export function validateDetails(name: string, description: string): string | null {
  const n = name.trim();
  if (n.length < 2 || n.length > 100) return 'Team name must be 2–100 characters.';
  if (description.trim().length > 1000) return 'Description must be 1000 characters or fewer.';
  return null;
}
