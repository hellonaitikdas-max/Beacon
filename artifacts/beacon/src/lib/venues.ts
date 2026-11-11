import type { QueryClient } from '@tanstack/react-query';
import { getListVenuesQueryKey, getListVenueConflictsQueryKey } from '@workspace/api-client-react';

export const MAX_VENUES = 1000;

export type GeneratorSpec = { blocks: string; floors: string; rooms: string; startFloor: string };
export const DEFAULT_SPEC: GeneratorSpec = { blocks: 'A, B, C', floors: '5', rooms: '5', startFloor: '1' };
export const SUGGESTED_SPECIAL = ['Auditorium', 'Mini Auditorium', 'Bosch Room', 'Robotics Lab', 'Atrium'];

export function splitList(s: string): string[] {
  return s.split(/[,\n]/).map((x) => x.trim().replace(/\s+/g, ' ')).filter(Boolean);
}

/** Match campus room labels such as A101/B304. Floor 0 is labelled G. */
export function generateRooms(spec: GeneratorSpec): { names: string[]; error: string | null } {
  const blocks = splitList(spec.blocks);
  const floors = Number(spec.floors), rooms = Number(spec.rooms), start = Number(spec.startFloor);
  if (!blocks.length) return { names: [], error: 'Add at least one block, e.g. A, B, C.' };
  if (blocks.some((b) => b.length > 40)) return { names: [], error: 'Block labels must be 40 characters or fewer.' };
  if (!Number.isInteger(floors) || floors < 1 || floors > 50) return { names: [], error: 'Floors must be a whole number from 1 to 50.' };
  if (!Number.isInteger(rooms) || rooms < 1 || rooms > 99) return { names: [], error: 'Rooms per floor must be a whole number from 1 to 99.' };
  if (!Number.isInteger(start) || start < 0 || start > 9) return { names: [], error: 'First floor number must be 0 to 9.' };
  const out: string[] = [];
  for (const b of blocks) {
    for (let f = start; f < start + floors; f++) {
      for (let r = 1; r <= rooms; r++) {
        out.push(`${b}${f === 0 ? 'G' : f}${String(r).padStart(2, '0')}`);
      }
    }
  }
  if (out.length > MAX_VENUES) return { names: [], error: `That generates ${out.length} rooms; the limit is ${MAX_VENUES}.` };
  return { names: out, error: null };
}

/** Case-insensitive de-duplication that keeps the first spelling. */
export function mergeNames(existing: string[], add: string[]): string[] {
  const seen = new Set(existing.map((n) => n.toLowerCase()));
  const out = [...existing];
  for (const n of add) {
    const k = n.toLowerCase();
    if (n.length < 2 || n.length > 120 || seen.has(k)) continue;
    seen.add(k); out.push(n);
  }
  return out.slice(0, MAX_VENUES);
}

export function invalidateVenues(qc: QueryClient) {
  qc.invalidateQueries({ queryKey: getListVenuesQueryKey() });
  qc.invalidateQueries({ queryKey: getListVenueConflictsQueryKey() });
}
