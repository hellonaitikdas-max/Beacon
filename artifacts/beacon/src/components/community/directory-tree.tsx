import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { ChevronRight, Folder, FolderOpen, FolderPlus, Pencil, Trash2, X, Check } from 'lucide-react';
import {
  useCreateDirectorySection, useUpdateDirectorySection, useDeleteDirectorySection,
  getListDirectorySectionsQueryKey, getListCampusGroupsQueryKey,
} from '@workspace/api-client-react';
import type { DirectorySection } from '@workspace/api-client-react';
import { ConfirmAction } from '@/components/community/confirm';
import { errMessage } from '@/lib/beacon';

export type SectionNode = DirectorySection & { children: SectionNode[]; depth: number };

export function buildTree(sections: DirectorySection[]): { roots: SectionNode[]; byId: Map<number, SectionNode> } {
  const byId = new Map<number, SectionNode>();
  for (const s of sections) byId.set(s.id, { ...s, children: [], depth: 0 });
  const roots: SectionNode[] = [];
  for (const n of byId.values()) {
    const p = n.parentId != null ? byId.get(n.parentId) : undefined;
    if (p) p.children.push(n); else roots.push(n);
  }
  const sort = (arr: SectionNode[], depth: number) => {
    arr.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
    for (const n of arr) { n.depth = depth; sort(n.children, depth + 1); }
  };
  sort(roots, 0);
  return { roots, byId };
}

export function flatten(roots: SectionNode[]): SectionNode[] {
  const out: SectionNode[] = [];
  const walk = (arr: SectionNode[]) => { for (const n of arr) { out.push(n); walk(n.children); } };
  walk(roots);
  return out;
}

export function pathOf(id: number | null | undefined, byId: Map<number, SectionNode>): SectionNode[] {
  const out: SectionNode[] = [];
  const seen = new Set<number>();
  let cur = id != null ? byId.get(id) : undefined;
  while (cur && !seen.has(cur.id)) { seen.add(cur.id); out.unshift(cur); cur = cur.parentId != null ? byId.get(cur.parentId) : undefined; }
  return out;
}

export function subtreeIds(node: SectionNode): Set<number> {
  const s = new Set<number>();
  const walk = (n: SectionNode) => { s.add(n.id); n.children.forEach(walk); };
  walk(node);
  return s;
}

function useInvalidate() {
  const qc = useQueryClient();
  return () => {
    qc.invalidateQueries({ queryKey: getListDirectorySectionsQueryKey() });
    qc.invalidateQueries({ queryKey: getListCampusGroupsQueryKey() });
  };
}

export function NewFolderForm({ parentId, onDone, label }: { parentId: number | null; onDone: (created?: DirectorySection) => void; label: string }) {
  const create = useCreateDirectorySection();
  const invalidate = useInvalidate();
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const n = name.trim();
  return (
    <form className="p-3 border-b border-[#d8d6d0] bg-[#f6f5f0] snap-in" onSubmit={(e) => {
      e.preventDefault();
      if (n.length < 2 || n.length > 100) { setError('Folder name must be 2 to 100 characters.'); return; }
      setError(null);
      create.mutate({ data: { name: n, parentId } }, { onSuccess: (s) => { invalidate(); onDone(s); }, onError: (x) => setError(errMessage(x, 'Could not create folder.')) });
    }} data-testid="form-new-folder">
      <label className="eyebrow block mb-1.5" htmlFor="new-folder">{label}</label>
      <div className="flex gap-2">
        <input id="new-folder" className="field h-10" autoFocus value={name} maxLength={100} onChange={(e) => setName(e.target.value)} placeholder="e.g. Courses, CS101, Section B" data-testid="input-folder-name" />
        <button type="submit" className="btn btn-ink btn-sm h-10 shrink-0" disabled={create.isPending} aria-label="Create folder" data-testid="button-create-folder"><Check size={13} /></button>
        <button type="button" className="btn btn-line btn-sm h-10 shrink-0" onClick={() => onDone()} aria-label="Cancel"><X size={13} /></button>
      </div>
      {error && <p className="text-[13px] text-[#d9232e] mt-1" role="alert">{error}</p>}
    </form>
  );
}

function FolderRow({ node, selected, onSelect, manage, expanded, toggle, counts }: {
  node: SectionNode; selected: number | null; onSelect: (id: number | null) => void; manage: boolean;
  expanded: Set<number>; toggle: (id: number) => void; counts: Map<number, number>;
}) {
  const update = useUpdateDirectorySection();
  const del = useDeleteDirectorySection();
  const invalidate = useInvalidate();
  const [mode, setMode] = useState<'view' | 'rename' | 'add'>('view');
  const [name, setName] = useState(node.name);
  const [error, setError] = useState<string | null>(null);
  const open = expanded.has(node.id);
  const active = selected === node.id;
  const Icon = open ? FolderOpen : Folder;
  return (
    <li>
      <div className={`group flex items-center border-b border-[#d8d6d0] snap ${active ? 'bg-[#111] text-[#f6f5f0]' : 'hover:bg-[#f6f5f0]'}`} style={{ paddingLeft: 8 + node.depth * 14 }}>
        <button type="button" className={`h-10 w-7 shrink-0 inline-flex items-center justify-center ${node.children.length ? '' : 'invisible'}`} onClick={() => toggle(node.id)} aria-label={open ? `Collapse ${node.name}` : `Expand ${node.name}`} aria-expanded={open}>
          <ChevronRight size={13} className={`transition-transform ${open ? 'rotate-90' : ''}`} />
        </button>
        <button type="button" onClick={() => { onSelect(node.id); if (!open) toggle(node.id); }} className="flex-1 min-w-0 h-10 flex items-center gap-2 text-left text-[14px]" aria-current={active ? 'true' : undefined} data-testid={`button-folder-${node.id}`}>
          <Icon size={14} className={active ? 'text-[#ff3b00]' : ''} /><span className="truncate">{node.name}</span>
          <span className="mono text-[10px] opacity-60 ml-auto pr-2">{counts.get(node.id) ?? 0}</span>
        </button>
        {manage && (
          <span className="flex shrink-0 pr-1">
            <button type="button" className="h-8 w-8 inline-flex items-center justify-center opacity-70 hover:opacity-100" onClick={() => setMode(mode === 'add' ? 'view' : 'add')} aria-label={`Add folder inside ${node.name}`} data-testid={`button-add-subfolder-${node.id}`}><FolderPlus size={13} /></button>
            <button type="button" className="h-8 w-8 inline-flex items-center justify-center opacity-70 hover:opacity-100" onClick={() => { setMode(mode === 'rename' ? 'view' : 'rename'); setName(node.name); }} aria-label={`Rename ${node.name}`} data-testid={`button-rename-folder-${node.id}`}><Pencil size={13} /></button>
          </span>
        )}
      </div>
      {mode === 'add' && <NewFolderForm parentId={node.id} label={`New folder inside ${node.name}`} onDone={(s) => { setMode('view'); if (s) { if (!open) toggle(node.id); onSelect(s.id); } }} />}
      {mode === 'rename' && (
        <div className="p-3 border-b border-[#d8d6d0] bg-[#f6f5f0] space-y-2 snap-in">
          <form className="flex gap-2" onSubmit={(e) => {
            e.preventDefault();
            const n = name.trim();
            if (n.length < 2 || n.length > 100) { setError('Folder name must be 2 to 100 characters.'); return; }
            setError(null);
            update.mutate({ id: node.id, data: { name: n, parentId: node.parentId } }, { onSuccess: () => { invalidate(); setMode('view'); }, onError: (x) => setError(errMessage(x, 'Could not rename.')) });
          }}>
            <input className="field h-10" autoFocus value={name} maxLength={100} onChange={(e) => setName(e.target.value)} aria-label="Folder name" data-testid={`input-rename-folder-${node.id}`} />
            <button type="submit" className="btn btn-ink btn-sm h-10 shrink-0" disabled={update.isPending} aria-label="Save" data-testid={`button-save-folder-${node.id}`}><Check size={13} /></button>
            <button type="button" className="btn btn-line btn-sm h-10 shrink-0" onClick={() => setMode('view')} aria-label="Cancel"><X size={13} /></button>
          </form>
          <ConfirmAction label="Delete folder" confirmLabel="Delete" prompt="DELETE FOLDER?" icon={<Trash2 size={13} />} pending={del.isPending}
            onConfirm={() => { setError(null); del.mutate({ id: node.id }, { onSuccess: () => { invalidate(); if (active) onSelect(node.parentId ?? null); }, onError: (x) => setError(errMessage(x, 'Could not delete. Empty the folder first.')) }); }} testId={`button-delete-folder-${node.id}`} />
          {error && <p className="text-[13px] text-[#d9232e]" role="alert">{error}</p>}
        </div>
      )}
      {open && node.children.length > 0 && (
        <ul>{node.children.map((c) => <FolderRow key={c.id} node={c} selected={selected} onSelect={onSelect} manage={manage} expanded={expanded} toggle={toggle} counts={counts} />)}</ul>
      )}
    </li>
  );
}

export function DirectoryTree({ roots, selected, onSelect, manage, counts, total, unfiled }: {
  roots: SectionNode[]; selected: number | null | 'unfiled'; onSelect: (id: number | null | 'unfiled') => void; manage: boolean;
  counts: Map<number, number>; total: number; unfiled: number;
}) {
  const [expanded, setExpanded] = useState<Set<number>>(() => new Set(roots.map((r) => r.id)));
  const [adding, setAdding] = useState(false);
  const toggle = (id: number) => setExpanded((p) => { const n = new Set(p); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const sel = typeof selected === 'number' ? selected : null;
  const rootBtn = (key: null | 'unfiled', label: string, count: number) => (
    <button type="button" onClick={() => onSelect(key)} className={`w-full h-10 px-3 flex items-center gap-2 text-[14px] border-b border-[#d8d6d0] snap ${selected === key ? 'bg-[#111] text-[#f6f5f0]' : 'hover:bg-[#f6f5f0]'}`} data-testid={`button-folder-${key ?? 'all'}`}>
      <Folder size={14} /> {label}<span className="mono text-[10px] opacity-60 ml-auto">{count}</span>
    </button>
  );
  return (
    <nav aria-label="Directory folders" className="border border-[#111] bg-white" data-testid="panel-directory-tree">
      <div className="bg-[#111] text-[#f6f5f0] h-9 px-3 flex items-center justify-between mono text-[11px] tracking-[0.1em]">
        <span>FOLDERS</span>
        {manage && <button type="button" className="inline-flex items-center gap-1 hover:text-[#ff3b00]" onClick={() => setAdding((v) => !v)} data-testid="button-add-root-folder"><FolderPlus size={12} /> NEW</button>}
      </div>
      {adding && <NewFolderForm parentId={null} label="New top-level folder" onDone={(s) => { setAdding(false); if (s) onSelect(s.id); }} />}
      {rootBtn(null, 'All groups', total)}
      <ul className="max-h-[50dvh] md:max-h-[60dvh] overflow-y-auto">
        {roots.map((r) => <FolderRow key={r.id} node={r} selected={sel} onSelect={onSelect} manage={manage} expanded={expanded} toggle={toggle} counts={counts} />)}
      </ul>
      {rootBtn('unfiled', 'Unfiled', unfiled)}
      {roots.length === 0 && <p className="px-3 py-3 text-[12.5px] text-[#52524e]">{manage ? 'No folders yet. Create one such as Courses, then nest course and section folders.' : 'Faculty and admins have not created folders yet.'}</p>}
    </nav>
  );
}
