import { useState } from 'react';
import { Plus, Wand2, X } from 'lucide-react';
import { DEFAULT_SPEC, MAX_VENUES, SUGGESTED_SPECIAL, generateRooms, mergeNames, splitList, type GeneratorSpec } from '@/lib/venues';

/**
 * Builds a list of venue names: block/floor/room generator plus individually named spaces.
 * `existing` lets the caller hide names already stored on the server.
 */
export function VenueGenerator({ value, onChange, existing = [], compact = false }: {
  value: string[]; onChange: (names: string[]) => void; existing?: string[]; compact?: boolean;
}) {
  const [spec, setSpec] = useState<GeneratorSpec>(DEFAULT_SPEC);
  const [special, setSpecial] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);
  const taken = new Set(existing.map((n) => n.toLowerCase()));
  const add = (names: string[]) => {
    const fresh = names.filter((n) => !taken.has(n.toLowerCase()));
    const merged = mergeNames(value, fresh);
    const skipped = names.length - (merged.length - value.length);
    setError(skipped > 0 ? `${skipped} name${skipped === 1 ? '' : 's'} skipped as duplicates, invalid length, or over the ${MAX_VENUES} limit.` : null);
    onChange(merged);
  };
  const generate = () => {
    const r = generateRooms(spec);
    if (r.error) { setError(r.error); return; }
    add(r.names);
  };
  const addSpecial = () => {
    const names = splitList(special);
    if (!names.length) { setError('Type one or more space names, separated by commas or new lines.'); return; }
    add(names); setSpecial('');
  };
  const shown = showAll ? value : value.slice(0, 48);
  const setS = (k: keyof GeneratorSpec) => (e: React.ChangeEvent<HTMLInputElement>) => setSpec({ ...spec, [k]: e.target.value });
  const preview = generateRooms(spec);

  return (
    <div className="border border-[#d8d6d0] bg-white" data-testid="panel-venue-generator"
      onKeyDown={(e) => { if (e.key === 'Enter' && (e.target as HTMLElement).tagName === 'INPUT') e.preventDefault(); }}>
      <div className="px-4 py-2 border-b border-[#d8d6d0] flex items-center justify-between gap-3">
        <span className="eyebrow">Room generator</span>
        <span className="mono text-[10.5px] text-[#52524e]">{preview.error ? 'CHECK INPUTS' : `${preview.names.length} ROOMS / e.g. ${preview.names[0] ?? ''}`}</span>
      </div>
      <div className={`p-4 grid gap-3 ${compact ? 'grid-cols-2' : 'grid-cols-2 md:grid-cols-4'}`}>
        <label className="col-span-2 md:col-span-1 block"><span className="eyebrow block mb-1.5">Blocks</span>
          <input className="field h-11" value={spec.blocks} onChange={setS('blocks')} placeholder="A, B, C" data-testid="input-gen-blocks" /></label>
        <label className="block"><span className="eyebrow block mb-1.5">Floors</span>
          <input className="field h-11 mono" type="number" min={1} max={50} value={spec.floors} onChange={setS('floors')} data-testid="input-gen-floors" /></label>
        <label className="block"><span className="eyebrow block mb-1.5">Rooms / floor</span>
          <input className="field h-11 mono" type="number" min={1} max={99} value={spec.rooms} onChange={setS('rooms')} data-testid="input-gen-rooms" /></label>
        <label className="block"><span className="eyebrow block mb-1.5">First floor</span>
          <input className="field h-11 mono" type="number" min={0} max={9} value={spec.startFloor} onChange={setS('startFloor')} data-testid="input-gen-start-floor" /></label>
        <button type="button" className={`btn btn-ink btn-sm self-end ${compact ? 'col-span-2' : 'col-span-2 md:col-span-4 md:justify-self-start'}`} onClick={generate} data-testid="button-generate-rooms"><Wand2 size={13} /> Generate rooms</button>
      </div>
      <div className="px-4 py-2 border-y border-[#d8d6d0] eyebrow">Named spaces</div>
      <div className="p-4 space-y-3">
        <div className="flex flex-wrap gap-2">
          {SUGGESTED_SPECIAL.map((s) => (
            <button type="button" key={s} onClick={() => add([s])} className="mono text-[11px] border border-[#d8d6d0] px-2 h-8 inline-flex items-center gap-1 hover:bg-[#111] hover:text-[#f6f5f0] hover:border-[#111] snap" data-testid={`button-suggest-${s.toLowerCase().replace(/\s/g, '-')}`}>
              <Plus size={11} /> {s}
            </button>
          ))}
        </div>
        <div className="flex flex-col sm:flex-row gap-2">
          <textarea className="field" rows={2} value={special} onChange={(e) => setSpecial(e.target.value)} placeholder="Seminar Hall 2, Design Studio, Football Ground" aria-label="Named spaces" data-testid="input-special-spaces" />
          <button type="button" className="btn btn-line btn-sm sm:self-start shrink-0" onClick={addSpecial} data-testid="button-add-special"><Plus size={13} /> Add</button>
        </div>
      </div>
      {error && <p className="px-4 pb-3 text-[13px] text-[#d9232e]" role="alert" data-testid="text-generator-error">{error}</p>}
      <div className="border-t border-[#d8d6d0]">
        <div className="px-4 py-2 flex items-center justify-between gap-3">
          <span className="eyebrow">Queued <span className="text-[#ff3b00]">{value.length}</span></span>
          {value.length > 0 && <button type="button" className="mono text-[10.5px] underline underline-offset-4 hover:text-[#ff3b00]" onClick={() => { onChange([]); setError(null); }} data-testid="button-clear-venues">CLEAR ALL</button>}
        </div>
        {value.length === 0 ? (
          <p className="px-4 pb-4 text-[13.5px] text-[#52524e]">Nothing queued yet. Generate rooms or add named spaces.</p>
        ) : (
          <div className="px-4 pb-4 flex flex-wrap gap-1.5 max-h-56 overflow-y-auto" data-testid="list-queued-venues">
            {shown.map((n) => (
              <span key={n} className="mono text-[11px] bg-[#f6f5f0] border border-[#d8d6d0] pl-2 h-7 inline-flex items-center gap-1">
                {n}
                <button type="button" aria-label={`Remove ${n}`} className="h-7 w-7 inline-flex items-center justify-center hover:text-[#d9232e]" onClick={() => onChange(value.filter((x) => x !== n))}><X size={11} /></button>
              </span>
            ))}
            {value.length > shown.length && <button type="button" className="mono text-[11px] underline px-2" onClick={() => setShowAll(true)} data-testid="button-show-all-venues">+{value.length - shown.length} MORE</button>}
          </div>
        )}
      </div>
    </div>
  );
}
