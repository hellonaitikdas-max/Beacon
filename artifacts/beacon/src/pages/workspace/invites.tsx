import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Copy, Check, Plus } from 'lucide-react';
import {
  useListInvites,
  useCreateInvite,
  useRevokeInvite,
  getListInvitesQueryKey,
  getGetWorkspaceQueryKey,
} from '@workspace/api-client-react';
import type { Invite } from '@workspace/api-client-react';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { useToast } from '@/hooks/use-toast';
import { PageHead } from '@/components/workspace-shell';
import { ErrorPanel, SkeletonRows } from '@/components/brand';
import { errMessage, fmtDate, fmtTime } from '@/lib/beacon';

function statusOf(i: Invite) {
  if (!i.isActive) return { label: 'REVOKED', cls: 'bg-[#d9232e] text-white' };
  if (i.usedCount >= i.maxUses) return { label: 'EXHAUSTED', cls: 'bg-[#e5a000] text-[#111]' };
  return { label: 'ACTIVE', cls: 'bg-[#008a4b] text-white' };
}

function CopyCode({ code }: { code: string }) {
  const [done, setDone] = useState(false);
  const { toast } = useToast();
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setDone(true);
      toast({ title: 'Code copied', description: `${code} is on your clipboard.` });
      setTimeout(() => setDone(false), 1600);
    } catch {
      toast({ title: 'Copy failed', description: 'Select the code and copy it manually.', variant: 'destructive' });
    }
  };
  return (
    <button onClick={copy} className={`group flex items-center gap-3 snap ${done ? 'text-[#008a4b]' : 'hover:text-[#ff3b00]'}`} data-testid={`button-copy-${code}`}>
      <span className="mono text-[17px] font-semibold tracking-[0.14em]">{code}</span>
      {done ? <Check size={15} /> : <Copy size={14} className="opacity-50 group-hover:opacity-100" />}
    </button>
  );
}

export default function Invites() {
  const qc = useQueryClient();
  const { toast } = useToast();
  const { data, isLoading, error, refetch } = useListInvites({ query: { queryKey: getListInvitesQueryKey(), refetchInterval: 10000 } });
  const create = useCreateInvite();
  const revoke = useRevokeInvite();
  const [role, setRole] = useState<'member' | 'faculty'>('member');
  const [maxUses, setMaxUses] = useState('50');
  const [fresh, setFresh] = useState<Invite | null>(null);
  const [target, setTarget] = useState<Invite | null>(null);
  const [filter, setFilter] = useState<'all' | 'active'>('all');

  const uses = Number(maxUses);
  const validUses = Number.isInteger(uses) && uses >= 1 && uses <= 10000;
  const refresh = () => {
    qc.invalidateQueries({ queryKey: getListInvitesQueryKey() });
    qc.invalidateQueries({ queryKey: getGetWorkspaceQueryKey() });
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!validUses) return;
    create.mutate({ data: { roleAssigned: role, maxUses: uses } }, {
      onSuccess: (inv) => { setFresh(inv); refresh(); toast({ title: 'Code issued', description: `${inv.code} grants ${inv.roleAssigned} access.` }); },
      onError: (err) => toast({ title: 'Could not issue code', description: errMessage(err), variant: 'destructive' }),
    });
  };

  const confirmRevoke = () => {
    if (!target) return;
    const t = target;
    revoke.mutate({ id: t.id }, {
      onSuccess: () => { refresh(); if (fresh?.id === t.id) setFresh(null); toast({ title: 'Code revoked', description: `${t.code} no longer admits anyone.` }); setTarget(null); },
      onError: (err) => { toast({ title: 'Revoke failed', description: errMessage(err), variant: 'destructive' }); setTarget(null); },
    });
  };

  const list = (data ?? []).filter((i) => filter === 'all' || statusOf(i).label === 'ACTIVE');

  return (
    <>
      <PageHead index="02" eyebrow="Invite code registry" title={<>Invite codes</>} />
      <div className="grid grid-cols-1 xl:grid-cols-12">
        <section className="xl:col-span-4 border-b xl:border-b-0 xl:border-r border-[#d8d6d0] px-5 md:px-10 xl:px-8 py-8">
          <div className="eyebrow mb-5">Issue new code</div>
          <form onSubmit={submit} className="space-y-5">
            <div>
              <span className="eyebrow block mb-2">Role granted</span>
              <div className="grid grid-cols-2 border border-[#111]">
                {(['member', 'faculty'] as const).map((r) => (
                  <button type="button" key={r} onClick={() => setRole(r)}
                    className={`h-11 mono text-[11.5px] tracking-[0.08em] uppercase snap ${role === r ? (r === 'faculty' ? 'bg-[#0047ff] text-white' : 'bg-[#111] text-white') : 'bg-white hover:bg-[#f6f5f0]'} ${r === 'faculty' ? 'border-l border-[#111]' : ''}`}
                    data-testid={`toggle-invite-role-${r}`}>{r}</button>
                ))}
              </div>
            </div>
            <label className="block">
              <span className="flex justify-between mb-2"><span className="eyebrow">Maximum uses</span><span className="mono text-[10.5px] text-[#9a9890]">1–10000</span></span>
              <input type="number" min={1} max={10000} className="field mono" value={maxUses} onChange={(e) => setMaxUses(e.target.value)} data-testid="input-max-uses" />
            </label>
            <button type="submit" className="btn btn-signal w-full" disabled={!validUses || create.isPending} data-testid="button-create-invite">
              <span>{create.isPending ? 'Issuing' : 'Generate code'}</span><Plus size={16} />
            </button>
          </form>
          {fresh && (
            <div className="mt-6 border border-[#111] bg-white snap-in" data-testid="panel-fresh-code">
              <div className="bg-[#ff3b00] text-white mono text-[11px] tracking-[0.1em] px-4 py-2">NEWLY ISSUED</div>
              <div className="p-4">
                <CopyCode code={fresh.code} />
                <div className="mono text-[11px] text-[#52524e] mt-2 uppercase tracking-[0.06em]">{fresh.roleAssigned} / {fresh.maxUses} uses</div>
                <p className="text-[13px] text-[#3a3a37] mt-3">Share this code with the people it is meant for. They enter it on the Beacon landing page.</p>
              </div>
            </div>
          )}
        </section>

        <section className="xl:col-span-8 px-5 md:px-10 xl:px-8 py-8 min-w-0">
          <div className="flex items-center justify-between mb-5">
            <div className="eyebrow">Registry {data && `/ ${data.length} total`}</div>
            <div className="flex border border-[#111]">
              {(['all', 'active'] as const).map((f) => (
                <button key={f} onClick={() => setFilter(f)} className={`h-8 px-3 mono text-[10.5px] tracking-[0.08em] uppercase snap ${filter === f ? 'bg-[#111] text-white' : 'hover:bg-white'}`} data-testid={`filter-${f}`}>{f}</button>
              ))}
            </div>
          </div>
          {error && <ErrorPanel message={errMessage(error, 'Could not load invite codes.')} onRetry={() => refetch()} />}
          {isLoading && <SkeletonRows rows={5} />}
          {data && list.length === 0 && (
            <div className="border border-dashed border-[#b9b7af] p-10 text-center" data-testid="empty-invites">
              <div className="mono text-[56px] font-bold text-[#d8d6d0] leading-none">00</div>
              <p className="text-[18px] font-bold tracking-tight mt-4">{filter === 'active' ? 'No active codes.' : 'No codes issued yet.'}</p>
              <p className="text-[14px] text-[#52524e] mt-2">Generate a member code and share it. Nobody can join until you do.</p>
            </div>
          )}
          {data && list.length > 0 && (
            <div className="overflow-x-auto border-t border-[#111]">
              <table className="w-full min-w-[640px] text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#d8d6d0] mono text-[10.5px] tracking-[0.1em] text-[#52524e]">
                    <th className="py-3 pr-4 font-medium">CODE</th><th className="py-3 px-3 font-medium">ROLE</th><th className="py-3 px-3 font-medium">USAGE</th><th className="py-3 px-3 font-medium">ISSUED</th><th className="py-3 px-3 font-medium">STATUS</th><th className="py-3 pl-3" />
                  </tr>
                </thead>
                <tbody>
                  {list.map((i) => {
                    const s = statusOf(i);
                    const pct = Math.min(100, (i.usedCount / Math.max(1, i.maxUses)) * 100);
                    return (
                      <tr key={i.id} className={`border-b border-[#d8d6d0] ${i.isActive ? '' : 'opacity-55'}`} data-testid={`row-invite-${i.id}`}>
                        <td className="py-4 pr-4">{i.isActive ? <CopyCode code={i.code} /> : <span className="mono text-[17px] tracking-[0.14em] line-through">{i.code}</span>}</td>
                        <td className="py-4 px-3 mono text-[11.5px] uppercase">{i.roleAssigned}</td>
                        <td className="py-4 px-3 w-[160px]">
                          <div className="mono text-[12px]">{i.usedCount}<span className="text-[#9a9890]"> / {i.maxUses}</span></div>
                          <div className="h-1 bg-[#e3e1d9] mt-1.5"><div className="h-1 bg-[#ff3b00]" style={{ width: `${pct}%` }} /></div>
                        </td>
                        <td className="py-4 px-3 mono text-[11.5px] text-[#52524e]">{fmtDate(i.createdAt)}<span className="block text-[10.5px]">{fmtTime(i.createdAt)}</span></td>
                        <td className="py-4 px-3"><span className={`mono text-[10.5px] tracking-[0.1em] font-semibold px-2 py-1 ${s.cls}`}>{s.label}</span></td>
                        <td className="py-4 pl-3 text-right">
                          {i.isActive && <button className="btn btn-danger btn-sm" onClick={() => setTarget(i)} data-testid={`button-revoke-${i.id}`}>Revoke</button>}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      <AlertDialog open={!!target} onOpenChange={(o) => !o && !revoke.isPending && setTarget(null)}>
        <AlertDialogContent className="rounded-none border border-[#111] bg-[#f6f5f0] p-0 gap-0 shadow-none">
          <div className="bg-[#d9232e] text-white mono text-[11px] tracking-[0.1em] px-6 py-2.5">CONFIRM REVOCATION</div>
          <AlertDialogHeader className="p-6 text-left">
            <AlertDialogTitle className="text-[26px] font-bold tracking-[-0.03em]">Revoke <span className="mono tracking-[0.1em]">{target?.code}</span>?</AlertDialogTitle>
            <AlertDialogDescription className="text-[15px] text-[#3a3a37]">
              Anyone holding this code will no longer be able to join. People who already joined keep their membership. This cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="p-6 pt-0 gap-2">
            <AlertDialogCancel className="btn btn-line rounded-none mt-0" data-testid="button-cancel-revoke">Keep active</AlertDialogCancel>
            <AlertDialogAction className="btn rounded-none bg-[#d9232e] text-white border-[#d9232e] hover:bg-[#111] hover:border-[#111]" disabled={revoke.isPending}
              onClick={(e) => { e.preventDefault(); confirmRevoke(); }} data-testid="button-confirm-revoke">
              {revoke.isPending ? 'Revoking' : 'Revoke code'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
