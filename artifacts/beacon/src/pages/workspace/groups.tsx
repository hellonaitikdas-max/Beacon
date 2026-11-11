import { useEffect, useMemo, useRef, useState, type FormEvent, type MouseEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Check, ExternalLink, Link2, Plus, Search, Trash2, X } from 'lucide-react';
import {
  useListCampusGroups, useListDirectorySections, getListDirectorySectionsQueryKey, useSubmitCampusGroup, useReviewCampusGroup, useDeleteCampusGroup,
  getListCampusGroupsQueryKey, getCampusGroupLink, CampusGroupInputCategory,
} from '@workspace/api-client-react';
import type { CampusGroup, CampusGroupInputCategory as Category, ListCampusGroupsScope, Member } from '@workspace/api-client-react';
import { PageHead } from '@/components/workspace-shell';
import { ErrorPanel, SkeletonRows } from '@/components/brand';
import { EmptyBlock } from '@/components/events';
import { ConfirmAction, RefreshStatus } from '@/components/community/confirm';
import { DirectoryTree, buildTree, flatten, pathOf, subtreeIds, type SectionNode } from '@/components/community/directory-tree';
import { canManage, errMessage } from '@/lib/beacon';
import { useTitle } from '@/lib/events';

const WA = /^https:\/\/chat\.whatsapp\.com\/[A-Za-z0-9]{22}\/?(\?[^\s#]*)?(#[^\s]*)?$/;
const CATS = Object.values(CampusGroupInputCategory);
const CAT_LABEL: Record<Category, string> = { club: 'Club', hostel: 'Hostel', academic: 'Academic', other: 'Other' };
const STATUS_STYLE: Record<CampusGroup['status'], string> = {
  pending: 'bg-[#e5a000] text-[#111]',
  approved: 'bg-[#008a4b] text-white',
  rejected: 'bg-[#d9232e] text-white',
};

function GroupLink({ group }: { group: CampusGroup }) {
  const [url, setUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const openLink = async (event: MouseEvent<HTMLAnchorElement>) => {
    event.preventDefault();
    // Open synchronously for popup blockers, but never navigate without a fresh
    // server authorization check (the directory may have been moderated).
    const tab = window.open('about:blank', '_blank');
    if (tab) tab.opener = null;
    setLoading(true); setError(null);
    try {
      const fresh = await getCampusGroupLink(group.id);
      if (tab) tab.location.replace(fresh.url);
      else throw new Error('Allow popups to open this group, then try again.');
    } catch (e) {
      tab?.close(); setUrl(null); setError(errMessage(e, 'Link unavailable.'));
    } finally { setLoading(false); }
  };
  const fetchLink = async () => {
    setLoading(true); setError(null); setUrl(null);
    try {
      const res = await getCampusGroupLink(group.id);
      setUrl(res.url);
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => setUrl(null), 60000);
    } catch (e) {
      setError(errMessage(e, 'Link unavailable.'));
    } finally { setLoading(false); }
  };
  if (url) {
    return (
      <div className="flex flex-wrap items-center gap-2 snap-in">
        <a href={url} onClick={openLink} target="_blank" rel="noreferrer noopener" className="btn btn-signal btn-sm" data-testid={`link-open-group-${group.id}`}>
          {loading ? 'Checking access…' : 'Open in WhatsApp'} <ExternalLink size={13} />
        </a>
        {group.status !== 'approved' && <span className="mono text-[10.5px] text-[#52524e] break-all">{url}</span>}
      </div>
    );
  }
  return (
    <div className="flex flex-wrap items-center gap-2">
      <button type="button" className="btn btn-ink btn-sm" onClick={fetchLink} disabled={loading} data-testid={`button-get-link-${group.id}`}
        aria-label={`${group.status === 'approved' ? 'Get join link' : 'Inspect link'} for ${group.name}`}>
        <Link2 size={13} /> {loading ? 'Verifying…' : group.status === 'approved' ? 'Get join link' : 'Inspect link'}
      </button>
      {error && <span role="alert" className="text-[13px] text-[#d9232e]">{error}</span>}
    </div>
  );
}

function GroupRow({ g, me, scope, byId }: { g: CampusGroup; me: Member; scope: ListCampusGroupsScope; byId: Map<number, SectionNode> }) {
  const path = pathOf(g.sectionId, byId);
  const qc = useQueryClient();
  const manage = canManage(me.role);
  const review = useReviewCampusGroup();
  const del = useDeleteCampusGroup();
  const [error, setError] = useState<string | null>(null);
  const invalidate = () => qc.invalidateQueries({ queryKey: getListCampusGroupsQueryKey() });
  const decide = (decision: 'approved' | 'rejected') => {
    setError(null);
    review.mutate({ id: g.id, data: { decision } }, { onSuccess: invalidate, onError: (e) => setError(errMessage(e, 'Review failed.')) });
  };
  const remove = () => {
    setError(null);
    del.mutate({ id: g.id }, { onSuccess: invalidate, onError: (e) => setError(errMessage(e, 'Could not delete.')) });
  };
  const own = g.submittedBy === me.id;
  const canLink = g.status === 'approved' || own || manage;
  return (
    <li className="grid md:grid-cols-12 gap-4 border-b border-[#d8d6d0] px-5 md:px-10 py-5 bg-white snap-in" data-testid={`row-group-${g.id}`}>
      <div className="md:col-span-7 min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <span className="mono text-[10.5px] tracking-[0.08em] border border-[#111] px-2 py-0.5 uppercase">{CAT_LABEL[g.category]}</span>
          {scope !== 'directory' && <span className={`mono text-[10.5px] tracking-[0.08em] px-2 py-0.5 uppercase ${STATUS_STYLE[g.status]}`} data-testid={`status-group-${g.id}`}>{g.status}</span>}
          {g.status === 'approved' && scope === 'directory' && <span className="mono text-[10.5px] tracking-[0.08em] text-[#008a4b] flex items-center gap-1"><Check size={11} /> VERIFIED</span>}
        </div>
        {path.length > 0 && <div className="mono text-[10.5px] tracking-[0.06em] text-[#52524e] mt-2 break-words" data-testid={`text-group-path-${g.id}`}>{path.map((s) => s.name.toUpperCase()).join(' / ')}</div>}
        <h3 className="text-[20px] font-bold tracking-[-0.02em] mt-2 break-words" data-testid={`text-group-name-${g.id}`}>{g.name}</h3>
        {g.description && <p className="text-[14px] text-[#3a3a37] mt-1 whitespace-pre-wrap break-words">{g.description}</p>}
        <div className="mono text-[10.5px] text-[#52524e] mt-2">SUBMITTED BY {g.submittedByName.toUpperCase()}{own && ' (YOU)'} / {new Date(g.createdAt).toLocaleDateString()}</div>
      </div>
      <div className="md:col-span-5 flex flex-col gap-2 md:items-end">
        {canLink && <GroupLink group={g} />}
        {manage && g.status === 'pending' && (
          <div className="flex flex-wrap gap-2">
            <button className="btn btn-sm" style={{ background: '#008a4b', color: '#fff', borderColor: '#008a4b' }} onClick={() => decide('approved')} disabled={review.isPending} data-testid={`button-approve-group-${g.id}`} aria-label={`Approve ${g.name}`}><Check size={13} /> Approve</button>
            <ConfirmAction label="Reject" confirmLabel="Reject" prompt="REJECT THIS GROUP?" icon={<X size={13} />} pending={review.isPending} onConfirm={() => decide('rejected')} testId={`button-reject-group-${g.id}`} />
          </div>
        )}
        {manage && (
          <ConfirmAction label="Delete" confirmLabel="Delete" prompt="DELETE PERMANENTLY?" icon={<Trash2 size={13} />} pending={del.isPending} onConfirm={remove} testId={`button-delete-group-${g.id}`} />
        )}
        {error && <span role="alert" className="text-[13px] text-[#d9232e]">{error}</span>}
      </div>
    </li>
  );
}

function SubmitForm({ onDone, onSubmitted, folders, defaultSection }: { onDone: () => void; onSubmitted: () => void; folders: SectionNode[]; defaultSection: number | null }) {
  const [sectionId, setSectionId] = useState<number | null>(defaultSection);
  const qc = useQueryClient();
  const submit = useSubmitCampusGroup();
  const [name, setName] = useState('');
  const [category, setCategory] = useState<Category>('club');
  const [description, setDescription] = useState('');
  const [inviteUrl, setInviteUrl] = useState('');
  const [touched, setTouched] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const n = name.trim(), d = description.trim(), u = inviteUrl.trim();
  const errs = {
    name: n.length < 2 || n.length > 120 ? 'Name must be 2 to 120 characters.' : null,
    description: d.length > 500 ? 'Description must be 500 characters or fewer.' : null,
    inviteUrl: !WA.test(u) || u.length > 200 ? 'Use a WhatsApp invite: https://chat.whatsapp.com/ followed by a 22-character code.' : null,
  };
  const valid = !errs.name && !errs.description && !errs.inviteUrl;
  const onSubmit = (e: FormEvent) => {
    e.preventDefault(); setTouched(true);
    if (!valid) return;
    setError(null);
    submit.mutate({ data: { name: n, category, description: d, inviteUrl: u, sectionId } }, {
      onSuccess: () => { qc.invalidateQueries({ queryKey: getListCampusGroupsQueryKey() }); setName(''); setDescription(''); setInviteUrl(''); setTouched(false); onSubmitted(); },
      onError: (err) => setError(errMessage(err, 'Submission failed.')),
    });
  };
  return (
    <form onSubmit={onSubmit} className="border-b border-[#111] bg-white px-5 md:px-10 py-8 snap-in" aria-label="Submit a WhatsApp group" noValidate>
      <div className="eyebrow">New submission / starts pending faculty review</div>
      <div className="grid md:grid-cols-2 gap-5 mt-5">
        <div>
          <label htmlFor="g-name" className="eyebrow">Group name</label>
          <input id="g-name" className="field mt-2" value={name} maxLength={120} onChange={(e) => setName(e.target.value)} aria-invalid={touched && !!errs.name} data-testid="input-group-name" />
          {touched && errs.name && <p className="text-[13px] text-[#d9232e] mt-1">{errs.name}</p>}
        </div>
        <div>
          <label htmlFor="g-cat" className="eyebrow">Category</label>
          <select id="g-cat" className="field mt-2" value={category} onChange={(e) => setCategory(e.target.value as Category)} data-testid="select-group-category">
            {CATS.map((c) => <option key={c} value={c}>{CAT_LABEL[c]}</option>)}
          </select>
        </div>
        <div className="md:col-span-2">
          <label htmlFor="g-section" className="eyebrow">Folder</label>
          <select id="g-section" className="field mt-2" value={sectionId ?? ''} onChange={(e) => setSectionId(e.target.value ? Number(e.target.value) : null)} data-testid="select-group-section">
            <option value="">Unfiled (top level)</option>
            {folders.map((f) => <option key={f.id} value={f.id}>{`${'\u2014 '.repeat(f.depth)}${f.name}`}</option>)}
          </select>
        </div>
        <div className="md:col-span-2">
          <label htmlFor="g-url" className="eyebrow">WhatsApp invite link</label>
          <input id="g-url" className="field mt-2 mono" type="url" inputMode="url" value={inviteUrl} placeholder="https://chat.whatsapp.com/XXXXXXXXXXXXXXXXXXXXXX" onChange={(e) => setInviteUrl(e.target.value)} aria-invalid={touched && !!errs.inviteUrl} data-testid="input-group-url" />
          {touched && errs.inviteUrl && <p className="text-[13px] text-[#d9232e] mt-1">{errs.inviteUrl}</p>}
        </div>
        <div className="md:col-span-2">
          <label htmlFor="g-desc" className="eyebrow">Description (optional)</label>
          <textarea id="g-desc" className="field mt-2" rows={3} value={description} onChange={(e) => setDescription(e.target.value)} aria-invalid={touched && !!errs.description} data-testid="input-group-description" />
          <div className="flex justify-between"><span className="text-[13px] text-[#d9232e]">{touched && errs.description}</span><span className="mono text-[10.5px] text-[#52524e]">{d.length}/500</span></div>
        </div>
      </div>
      {error && <div role="alert" className="mt-4 border-l-4 border-[#d9232e] bg-[#fbeeee] px-4 py-3 text-[14px] text-[#8e1219]" data-testid="text-submit-error">{error}</div>}
      <div className="flex flex-wrap gap-3 mt-6">
        <button type="submit" className="btn btn-signal" disabled={submit.isPending} data-testid="button-submit-group">{submit.isPending ? 'Submitting…' : 'Submit for review'}</button>
        <button type="button" className="btn btn-line" onClick={onDone} disabled={submit.isPending} data-testid="button-cancel-group">Cancel</button>
      </div>
    </form>
  );
}

export default function Groups({ me }: { me: Member }) {
  useTitle('WhatsApp directory');
  const manage = canManage(me.role);
  const [scope, setScope] = useState<ListCampusGroupsScope>('directory');
  const [search, setSearch] = useState('');
  const [q, setQ] = useState('');
  const [creating, setCreating] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  useEffect(() => { const t = window.setTimeout(() => setQ(search.trim().slice(0, 100)), 250); return () => window.clearTimeout(t); }, [search]);
  const params = { scope, ...(q ? { q } : {}) };
  const list = useListCampusGroups(params, { query: { queryKey: getListCampusGroupsQueryKey(params), refetchInterval: 10000 } });
  const tabs: { id: ListCampusGroupsScope; label: string }[] = [
    { id: 'directory', label: 'Verified directory' },
    { id: 'mine', label: 'My submissions' },
    ...(manage ? [{ id: 'review' as const, label: 'Pending review' }] : []),
  ];
  const sectionsQ = useListDirectorySections({ query: { queryKey: getListDirectorySectionsQueryKey(), refetchInterval: 30000 } });
  const { roots, byId } = useMemo(() => buildTree(sectionsQ.data ?? []), [sectionsQ.data]);
  const folders = useMemo(() => flatten(roots), [roots]);
  const [folder, setFolder] = useState<number | null | 'unfiled'>(null);
  const all = list.data ?? [];
  const selectedNode = typeof folder === 'number' ? byId.get(folder) : undefined;
  useEffect(() => { if (typeof folder === 'number' && sectionsQ.data && !byId.has(folder)) setFolder(null); }, [folder, byId, sectionsQ.data]);
  const counts = useMemo(() => {
    const m = new Map<number, number>();
    for (const g of all) for (const s of pathOf(g.sectionId, byId)) m.set(s.id, (m.get(s.id) ?? 0) + 1);
    return m;
  }, [all, byId]);
  const unfiledCount = all.filter((g) => g.sectionId == null || !byId.has(g.sectionId)).length;
  const groups = useMemo(() => {
    if (folder === null) return all;
    if (folder === 'unfiled') return all.filter((g) => g.sectionId == null || !byId.has(g.sectionId));
    const node = byId.get(folder);
    if (!node) return all;
    const ids = subtreeIds(node);
    return all.filter((g) => g.sectionId != null && ids.has(g.sectionId));
  }, [all, folder, byId]);
  const crumbs = selectedNode ? pathOf(selectedNode.id, byId) : [];

  return (
    <>
      <PageHead index="C2" eyebrow="Verified WhatsApp groups" title="Group directory">
        <div className="flex flex-col gap-3 md:items-end">
          <RefreshStatus fetching={list.isFetching} failed={!!list.error && !!list.data} every="10 SECONDS" testId="status-groups-refresh" />
          <button className="btn btn-ink btn-sm" onClick={() => { setCreating((v) => !v); setNotice(null); }} aria-expanded={creating} data-testid="button-toggle-submit-group"><Plus size={14} /> Submit a group</button>
        </div>
      </PageHead>
      <div className="border-b border-[#d8d6d0] px-5 md:px-10 py-3 bg-white">
        <p className="text-[13px] text-[#52524e]">Any campus member can submit a WhatsApp group. Every submission starts pending until faculty or an admin approves it. Access is checked each time you request or open a link. Campus verification does not guarantee an external invite is still active.</p>
      </div>
      {creating && <SubmitForm folders={folders} defaultSection={typeof folder === 'number' ? folder : null} onDone={() => { setCreating(false); }} onSubmitted={() => {
        setCreating(false); setSearch(''); setQ(''); setScope('mine');
        setNotice('Group submitted. It is pending Faculty/Admin verification.');
      }} />}
      {notice && <div role="status" className="px-5 md:px-10 py-3 bg-[#e5a000] mono text-[11px]">{notice}</div>}
      <div className="flex flex-col md:flex-row md:items-center gap-3 border-b border-[#d8d6d0] px-5 md:px-10 py-4">
        <div role="tablist" aria-label="Group views" className="flex overflow-x-auto border border-[#111]">
          {tabs.map((t) => (
            <button key={t.id} role="tab" aria-selected={scope === t.id} onClick={() => setScope(t.id)}
              className={`shrink-0 h-10 px-4 mono text-[11px] tracking-[0.06em] uppercase snap ${scope === t.id ? 'bg-[#111] text-[#f6f5f0]' : 'hover:bg-[#ebe9e2]'}`} data-testid={`tab-groups-${t.id}`}>{t.label}</button>
          ))}
        </div>
        <div className="relative md:ml-auto md:w-80">
          <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#52524e]" aria-hidden />
          <input className="field field-search" type="search" value={search} maxLength={100} onChange={(e) => setSearch(e.target.value)} placeholder="Search groups" aria-label="Search groups" data-testid="input-search-groups" />
        </div>
      </div>
      <div className="grid md:grid-cols-12">
        <div className="md:col-span-4 lg:col-span-3 p-5 md:border-r border-b md:border-b-0 border-[#d8d6d0]">
          {sectionsQ.isLoading ? <div className="h-48 skeleton-bar" /> : sectionsQ.error ? <ErrorPanel message={errMessage(sectionsQ.error, 'Folders could not be loaded.')} onRetry={() => sectionsQ.refetch()} />
            : <DirectoryTree roots={roots} selected={folder} onSelect={setFolder} manage={manage} counts={counts} total={all.length} unfiled={unfiledCount} />}
        </div>
        <div className="md:col-span-8 lg:col-span-9 min-w-0">
          <div className="px-5 md:px-6 py-3 border-b border-[#d8d6d0] mono text-[11px] tracking-[0.06em] flex flex-wrap items-center gap-1" data-testid="text-folder-breadcrumb">
            <button className="hover:text-[#ff3b00] underline-offset-4 hover:underline" onClick={() => setFolder(null)}>ALL GROUPS</button>
            {folder === 'unfiled' && <span>/ UNFILED</span>}
            {crumbs.map((c) => <span key={c.id} className="inline-flex items-center gap-1">/ <button className="hover:text-[#ff3b00] underline-offset-4 hover:underline" onClick={() => setFolder(c.id)}>{c.name.toUpperCase()}</button></span>)}
          </div>
      {list.isLoading ? <SkeletonRows rows={4} />
        : list.error && !list.data ? <div className="p-5 md:p-10"><ErrorPanel message={errMessage(list.error, 'Groups could not be loaded.')} onRetry={() => list.refetch()} /></div>
        : groups.length === 0 && folder === null ? (
          <div className="p-5 md:p-10">
            <EmptyBlock code={`GROUPS / ${scope.toUpperCase()} / 00`}
              title={q ? 'No matches.' : scope === 'review' ? 'Queue is clear.' : scope === 'mine' ? 'Nothing submitted yet.' : 'No verified groups yet.'}
              body={q ? `Nothing matches "${q}". Try a shorter term.` : scope === 'review' ? 'No WhatsApp groups are waiting for review.' : 'Submit your club, hostel or course group so classmates can find the real one.'}>
              {!q && scope !== 'review' && <button className="btn btn-ink btn-sm" onClick={() => setCreating(true)} data-testid="button-empty-submit-group">Submit a group</button>}
            </EmptyBlock>
          </div>
        ) : groups.length === 0 ? (
          <p className="px-5 md:px-6 py-8 text-[14px] text-[#52524e]" data-testid="text-folder-empty">No {scope === 'directory' ? 'approved ' : ''}groups in this folder{q ? ` match "${q}"` : ''}. {scope !== 'review' && <button className="underline font-semibold" onClick={() => setCreating(true)}>Submit one here</button>}</p>
        ) : (
          <ul className="border-t border-[#d8d6d0]" data-testid={`list-groups-${scope}`}>
            {groups.map((g) => <GroupRow key={g.id} g={g} me={me} scope={scope} byId={byId} />)}
          </ul>
        )}
        </div>
      </div>
    </>
  );
}
