import { useEffect, useRef, useState } from 'react';
import { Search, UserPlus, X } from 'lucide-react';
import { useListContactCandidates, getListContactCandidatesQueryKey } from '@workspace/api-client-react';
import type { ContactMember } from '@workspace/api-client-react';

const MAX = 20;

/** Searchable campus-member picker for optional event points of contact. */
export function PocPicker({ value, onChange }: { value: ContactMember[]; onChange: (v: ContactMember[]) => void }) {
  const [search, setSearch] = useState('');
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const blur = useRef<number | undefined>(undefined);
  useEffect(() => { const t = window.setTimeout(() => setQ(search.trim().slice(0, 100)), 250); return () => window.clearTimeout(t); }, [search]);
  const params = q ? { q } : undefined;
  const list = useListContactCandidates(params, { query: { queryKey: getListContactCandidatesQueryKey(params), enabled: open } });
  const chosen = new Set(value.map((v) => v.id));
  const options = (list.data ?? []).filter((m) => !chosen.has(m.id));
  const full = value.length >= MAX;

  return (
    <div data-testid="panel-poc-picker">
      {value.length > 0 && (
        <div className="flex flex-wrap gap-1.5 mb-2" data-testid="list-selected-pocs">
          {value.map((m) => (
            <span key={m.id} className="inline-flex items-center gap-1 pl-2.5 h-8 bg-[#111] text-[#f6f5f0] text-[13px]" data-testid={`chip-poc-${m.id}`}>
              {m.name}
              <button type="button" aria-label={`Remove ${m.name}`} className="h-8 w-8 inline-flex items-center justify-center hover:text-[#ff3b00]" onClick={() => onChange(value.filter((x) => x.id !== m.id))} data-testid={`button-remove-poc-${m.id}`}><X size={12} /></button>
            </span>
          ))}
        </div>
      )}
      <div className="relative">
        <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#52524e]" aria-hidden />
        <input id="ev-pocs" className="field field-search" role="combobox" aria-expanded={open} aria-controls="poc-listbox" autoComplete="off" disabled={full}
          placeholder={full ? `Limit of ${MAX} contacts reached` : 'Search campus members by name'} value={search}
          onFocus={() => { window.clearTimeout(blur.current); setOpen(true); }} onBlur={() => { blur.current = window.setTimeout(() => setOpen(false), 150); }}
          onChange={(e) => { setSearch(e.target.value); setOpen(true); }} data-testid="input-search-poc" />
        {open && (
          <ul id="poc-listbox" role="listbox" className="absolute z-30 left-0 right-0 mt-1 max-h-60 overflow-y-auto bg-white border border-[#111] snap-in" data-testid="list-poc-options">
            {list.isLoading ? <li className="p-3"><div className="h-8 skeleton-bar" /></li>
              : list.error ? <li className="px-4 py-3 text-[13px] text-[#d9232e]">Members could not be loaded. <button type="button" className="underline" onMouseDown={(e) => e.preventDefault()} onClick={() => list.refetch()}>Retry</button></li>
              : options.length === 0 ? <li className="px-4 py-3 text-[13.5px] text-[#52524e]">{q ? `No members match "${q}".` : 'No more members to add.'}</li>
              : options.map((m) => (
                <li key={m.id} role="option" aria-selected={false}>
                  <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => { onChange([...value, m]); setSearch(''); }}
                    className="w-full text-left px-4 h-10 flex items-center justify-between gap-3 text-[14px] hover:bg-[#f6f5f0] snap" data-testid={`option-poc-${m.id}`}>
                    <span className="truncate">{m.name}</span><UserPlus size={13} className="shrink-0 text-[#52524e]" />
                  </button>
                </li>
              ))}
          </ul>
        )}
      </div>
    </div>
  );
}
