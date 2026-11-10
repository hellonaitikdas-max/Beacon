import type { Role } from '@workspace/api-client-react';

export const JOIN_CODE_KEY = 'beacon.pendingJoinCode';
export const INTENT_KEY = 'beacon.intent';

export function storePendingCode(code: string) {
  try {
    sessionStorage.setItem(JOIN_CODE_KEY, code);
    sessionStorage.setItem(INTENT_KEY, 'join');
  } catch {
    /* storage unavailable */
  }
}
export function storeCreateIntent() {
  try {
    sessionStorage.setItem(INTENT_KEY, 'create');
    sessionStorage.removeItem(JOIN_CODE_KEY);
  } catch {
    /* storage unavailable */
  }
}
export function readIntent(): { intent: 'join' | 'create' | null; code: string } {
  try {
    const i = sessionStorage.getItem(INTENT_KEY);
    return {
      intent: i === 'join' || i === 'create' ? i : null,
      code: sessionStorage.getItem(JOIN_CODE_KEY) ?? '',
    };
  } catch {
    return { intent: null, code: '' };
  }
}
export function clearIntent() {
  try {
    sessionStorage.removeItem(INTENT_KEY);
    sessionStorage.removeItem(JOIN_CODE_KEY);
  } catch {
    /* storage unavailable */
  }
}

export function errStatus(e: unknown): number | undefined {
  if (e && typeof e === 'object' && 'status' in e) {
    const s = (e as { status: unknown }).status;
    return typeof s === 'number' ? s : undefined;
  }
  return undefined;
}

export function errMessage(e: unknown, fallback = 'Something went wrong.'): string {
  if (e && typeof e === 'object') {
    const d = (e as { data?: unknown }).data;
    if (d && typeof d === 'object' && 'error' in d) {
      const m = (d as { error: unknown }).error;
      if (typeof m === 'string' && m) return m;
    }
    const msg = (e as { message?: unknown }).message;
    if (typeof msg === 'string' && msg && !msg.startsWith('HTTP')) return msg;
  }
  return fallback;
}

export const ROLE_LABEL: Record<Role, string> = {
  member: 'Member',
  organiser: 'Organiser',
  faculty: 'Faculty',
  admin: 'Admin',
};

export const ROLE_COLOR: Record<Role, string> = {
  member: 'bg-[#111] text-[#f6f5f0]',
  organiser: 'bg-[#ff3b00] text-white',
  faculty: 'bg-[#0047ff] text-white',
  admin: 'bg-[#008a4b] text-white',
};

export function canManage(role: Role | undefined | null) {
  return role === 'faculty' || role === 'admin';
}

export function fmtDate(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}.${p(d.getMonth() + 1)}.${p(d.getDate())}`;
}
export function fmtTime(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getHours())}:${p(d.getMinutes())}`;
}
export function pad(n: number, w = 2) {
  return String(n).padStart(w, '0');
}
