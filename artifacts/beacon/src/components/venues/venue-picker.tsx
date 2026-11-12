import { useMemo, useRef, useState } from 'react';
import { Link } from 'wouter';
import { Check, MapPin } from 'lucide-react';
import { useListVenues, getListVenuesQueryKey } from '@workspace/api-client-react';

/** Searchable list of the institution's active managed venues. */
export function VenuePicker({ venueId, venueName, onChange, invalid, manage }: {
  venueId: number | null; venueName: string; onChange: (id: number | null, name: string) => void; invalid?: boolean; manage?: boolean;
}) {
  const q = useListVenues({ query: { queryKey: getListVenuesQueryKey(), refetchInterval: 60000 } });
  const [search, setSearch] = useState('');
  const [open, setOpen] = useState(false);
  const blurTimer = useRef<number | undefined>(undefined);
  const active = useMemo(() => (q.data ?? []).filter((v) => v.active).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })), [q.data]);
  const selected = (q.data ?? []).find((v) => v.id === venueId);
  const onlineSelected = venueId === null && venueName.trim().toLocaleLowerCase() === 'online';
  const term = search.trim().toLowerCase();
  const options = useMemo(() => [
    ...active.map((v) => ({ id: v.id as number | null, name: v.name })),
    { id: null, name: 'Online' },
  ], [active]);
  const matches = term ? options.filter((v) => v.name.toLowerCase().includes(term)) : options;
  const legacy = !!venueName && !onlineSelected && (!selected || !selected.active);

  if (q.isLoading) return <div className="h-12 skeleton-bar" aria-busy="true" />;
  if (q.error) return <div className="field flex items-center justify-between text-[13px] text-[#d9232e]"><span>Venues could not be loaded.</span><button type="button" className="mono text-[11px] underline" onClick={() => q.refetch()} data-testid="button-retry-venues">RETRY</button></div>;
  return (
    <div className="relative">
      <div className="relative">
        <MapPin size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#52524e]" aria-hidden />
        <input id="ev-venue" className="field field-search" role="combobox" aria-expanded={open} aria-controls="venue-listbox" aria-invalid={invalid}
          autoComplete="off" value={open ? search : onlineSelected ? 'Online' : selected?.active ? selected.name : ''} placeholder={onlineSelected ? 'Online' : `Search ${active.length} venues or choose Online`}
          onFocus={() => { window.clearTimeout(blurTimer.current); setOpen(true); setSearch(''); }}
          onBlur={() => { blurTimer.current = window.setTimeout(() => setOpen(false), 150); }}
          onChange={(e) => { setSearch(e.target.value); setOpen(true); }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && open) { e.preventDefault(); const m = matches[0]; if (m) { onChange(m.id, m.name); setOpen(false); setSearch(''); } }
            if (e.key === 'Escape') setOpen(false);
          }}
          data-testid="input-venue" />
      </div>
      {open && (
        <ul id="venue-listbox" role="listbox" className="absolute z-30 left-0 right-0 mt-1 max-h-64 overflow-y-auto bg-white border border-[#111] snap-in" data-testid="list-venue-options">
          {matches.length === 0 ? <li className="px-4 py-3 text-[13.5px] text-[#52524e]">No active venue matches "{search}".</li>
            : matches.slice(0, 200).map((v) => {
              const isSelected = v.id === null ? onlineSelected : v.id === venueId;
              return (
              <li key={v.id ?? 'online'} role="option" aria-selected={isSelected}>
                <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => { onChange(v.id, v.name); setOpen(false); setSearch(''); }}
                  className={`w-full text-left px-4 h-10 flex items-center justify-between text-[14px] snap ${isSelected ? 'bg-[#111] text-[#f6f5f0]' : 'hover:bg-[#f6f5f0]'}`} data-testid={v.id === null ? 'option-venue-online' : `option-venue-${v.id}`}>
                  <span className="truncate">{v.name}</span>{isSelected && <Check size={13} />}
                </button>
              </li>
              );
            })}
        </ul>
      )}
      {active.length === 0 && <p className="mono text-[11px] text-[#52524e] mt-1.5" data-testid="text-no-venues">
        No physical venues are set up. You can still choose Online. {manage && <Link href="/workspace/venues" className="underline font-semibold">Add campus venues</Link>}
      </p>}
      {legacy && <p className="mono text-[11px] text-[#c42d00] mt-1.5" data-testid="text-legacy-venue">CURRENTLY "{venueName.toUpperCase()}" {selected ? '(RETIRED)' : '(NOT MAPPED)'}. PICK AN ACTIVE VENUE TO SAVE.</p>}
    </div>
  );
}
