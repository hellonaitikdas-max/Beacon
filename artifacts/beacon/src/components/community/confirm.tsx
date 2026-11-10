import { useState, type ReactNode } from 'react';

export function ConfirmAction({ label, confirmLabel, prompt, onConfirm, pending, testId, icon }: {
  label: string; confirmLabel: string; prompt: string; onConfirm: () => void; pending?: boolean; testId: string; icon?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  if (!open) {
    return (
      <button type="button" className="btn btn-danger btn-sm" onClick={() => setOpen(true)} disabled={pending} data-testid={testId} aria-label={label}>
        {icon}{label}
      </button>
    );
  }
  return (
    <div role="alertdialog" aria-label={prompt} className="flex flex-wrap items-center gap-2 border border-[#d9232e] bg-[#fbeeee] px-3 py-2 snap-in">
      <span className="mono text-[11px] tracking-[0.06em] text-[#8e1219]">{prompt}</span>
      <button type="button" className="btn btn-sm" style={{ background: '#d9232e', color: '#fff', borderColor: '#d9232e' }}
        onClick={() => { onConfirm(); setOpen(false); }} disabled={pending} data-testid={`${testId}-confirm`}>{confirmLabel}</button>
      <button type="button" className="btn btn-line btn-sm" onClick={() => setOpen(false)} data-testid={`${testId}-cancel`} autoFocus>Cancel</button>
    </div>
  );
}

export function RefreshStatus({ fetching, failed, every, testId }: { fetching: boolean; failed: boolean; every: string; testId: string }) {
  return (
    <div className="flex items-center gap-2 mono text-[10.5px] tracking-[0.08em]" role="status" aria-live="polite" data-testid={testId}>
      {failed ? (
        <><span className="h-2 w-2 bg-[#d9232e]" /> <span className="text-[#d9232e]">REFRESH FAILED / SHOWING LAST KNOWN DATA</span></>
      ) : (
        <><span className={`h-2 w-2 bg-[#008a4b] ${fetching ? 'blink' : ''}`} /> <span className="text-[#52524e]">LIVE / REFRESHES EVERY {every}</span></>
      )}
    </div>
  );
}
