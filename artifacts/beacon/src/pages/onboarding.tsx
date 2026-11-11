import { useState } from 'react';
import { ThemeToggle } from '@/components/theme-toggle';
import { Redirect, useLocation } from 'wouter';
import { useClerk, useUser } from '@clerk/react';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowRight, Check, LogOut } from 'lucide-react';
import {
  useCreateInstitution,
  useJoinInstitution,
  useValidateInvite,
  getGetMeQueryKey,
  getGetWorkspaceQueryKey,
  getListMembersQueryKey,
  getListInvitesQueryKey,
} from '@workspace/api-client-react';
import type { Account, InviteValidation } from '@workspace/api-client-react';
import { Wordmark } from '@/components/brand';
import { RequireAccount } from '@/components/gates';
import { VenueGenerator } from '@/components/venues/venue-generator';
import { clearIntent, errMessage, readIntent } from '@/lib/beacon';

const basePath = import.meta.env.BASE_URL.replace(/\/$/, '');

function useFinish() {
  const qc = useQueryClient();
  const [, setLocation] = useLocation();
  return (acc: Account) => {
    clearIntent();
    qc.setQueryData(getGetMeQueryKey(), acc);
    qc.invalidateQueries({ queryKey: getGetWorkspaceQueryKey() });
    qc.invalidateQueries({ queryKey: getListMembersQueryKey() });
    qc.invalidateQueries({ queryKey: getListInvitesQueryKey() });
    setLocation('/workspace');
  };
}

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="flex justify-between items-baseline mb-2">
        <span className="eyebrow">{label}</span>
        {hint && <span className="mono text-[10.5px] text-[#9a9890]">{hint}</span>}
      </span>
      {children}
    </label>
  );
}

function ErrorLine({ e }: { e: unknown }) {
  return <div className="border-l-4 border-[#d9232e] bg-[#fbeeee] px-3 py-2.5 text-[13.5px] text-[#8e1219]" data-testid="text-form-error">{errMessage(e)}</div>;
}

function JoinForm({ defaultName, defaultCode }: { defaultName: string; defaultCode: string }) {
  const [code, setCode] = useState(defaultCode);
  const [name, setName] = useState(defaultName);
  const [checked, setChecked] = useState<InviteValidation | null>(null);
  const validate = useValidateInvite();
  const join = useJoinInstitution();
  const finish = useFinish();
  const clean = code.trim().toUpperCase();

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!checked) {
      validate.mutate({ data: { code: clean } }, { onSuccess: setChecked });
      return;
    }
    join.mutate({ data: { code: clean, memberName: name.trim() } }, { onSuccess: finish });
  };

  return (
    <form onSubmit={submit} className="space-y-6 snap-in">
      <Field label="Join code" hint="6–32 CHARACTERS">
        <input className="field field-code h-14" value={code} maxLength={32} autoFocus={!defaultCode} disabled={validate.isPending || join.isPending}
          onChange={(e) => { setCode(e.target.value.replace(/[^a-zA-Z0-9-]/g, '')); setChecked(null); validate.reset(); join.reset(); }}
          placeholder="XXXXXXXX" data-testid="input-join-code" />
      </Field>
      {checked && (
        <div className="border border-[#008a4b] snap-in" data-testid="panel-join-verified">
          <div className="bg-[#008a4b] text-white mono text-[11px] tracking-[0.1em] px-3 py-1.5 flex items-center gap-2"><Check size={13} /> VERIFIED</div>
          <div className="px-3 py-3 flex justify-between items-center gap-3">
            <span className="text-[18px] font-bold tracking-tight">{checked.institutionName}</span>
            <span className="mono text-[11px] uppercase tracking-[0.08em] text-[#52524e]">as {checked.roleAssigned}</span>
          </div>
        </div>
      )}
      <Field label="Your name, as your campus knows it" hint="2–100">
        <input className="field" value={name} maxLength={100} disabled={join.isPending} onChange={(e) => setName(e.target.value)} placeholder="Aarav Menon" data-testid="input-join-name" />
      </Field>
      {(validate.isError || join.isError) && <ErrorLine e={validate.error ?? join.error} />}
      <button type="submit" className="btn btn-signal w-full"
        disabled={clean.length < 6 || name.trim().length < 2 || validate.isPending || join.isPending} data-testid="button-join-submit">
        <span>{validate.isPending ? 'Verifying' : join.isPending ? 'Joining' : checked ? `Join ${checked.institutionName}` : 'Verify code'}</span>
        <ArrowRight size={16} />
      </button>
    </form>
  );
}

function CreateForm({ defaultName }: { defaultName: string }) {
  const [v, setV] = useState({ name: '', domain: '', description: '', memberName: defaultName });
  const [venues, setVenues] = useState<string[]>([]);
  const create = useCreateInstitution();
  const finish = useFinish();
  const set = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setV({ ...v, [k]: e.target.value });
  const valid = v.name.trim().length >= 2 && v.domain.trim().length >= 3 && v.memberName.trim().length >= 2 && v.description.length <= 1000 && venues.length >= 1;

  return (
    <form onSubmit={(e) => { e.preventDefault(); create.mutate({ data: { name: v.name.trim(), domain: v.domain.trim().toLowerCase(), description: v.description.trim(), memberName: v.memberName.trim(), venues } }, { onSuccess: finish }); }}
      className="space-y-6 snap-in">
      <Field label="Institution name" hint="2–150">
        <input className="field" value={v.name} maxLength={150} onChange={set('name')} placeholder="Newton School of Technology" data-testid="input-inst-name" />
      </Field>
      <Field label="Campus domain" hint="3–200">
        <input className="field mono" value={v.domain} maxLength={200} onChange={set('domain')} placeholder="nst.edu.in" data-testid="input-inst-domain" />
      </Field>
      <Field label="Description" hint={`${v.description.length}/1000`}>
        <textarea className="field" rows={3} value={v.description} maxLength={1000} onChange={set('description')} placeholder="What this space is for, in one or two lines." data-testid="input-inst-description" />
      </Field>
      <Field label="Your name (founding admin)" hint="2–100">
        <input className="field" value={v.memberName} maxLength={100} onChange={set('memberName')} placeholder="Dr. Kavya Iyer" data-testid="input-inst-member-name" />
      </Field>
      <div>
        <span className="flex justify-between items-baseline mb-2">
          <span className="eyebrow">Campus venues</span>
          <span className={`mono text-[10.5px] ${venues.length ? 'text-[#008a4b]' : 'text-[#d9232e]'}`} data-testid="text-onboarding-venue-count">{venues.length ? `${venues.length} QUEUED` : 'AT LEAST 1 REQUIRED'}</span>
        </span>
        <p className="text-[13px] text-[#52524e] mb-3">Events must be booked into these spaces, which prevents double-booking. You can add, rename or retire venues later.</p>
        <VenueGenerator value={venues} onChange={setVenues} compact />
      </div>
      {create.isError && <ErrorLine e={create.error} />}
      <button type="submit" className="btn btn-signal w-full" disabled={!valid || create.isPending} data-testid="button-create-submit">
        <span>{create.isPending ? 'Provisioning space' : 'Provision institution space'}</span>
        <ArrowRight size={16} />
      </button>
    </form>
  );
}

function OnboardingInner() {
  const { user } = useUser();
  const { signOut } = useClerk();
  const pending = readIntent();
  const [mode, setMode] = useState<'join' | 'create'>(pending.intent === 'create' ? 'create' : 'join');
  const defaultName = user?.fullName ?? '';

  return (
    <div className="min-h-[100dvh] bg-[#f6f5f0]">
      <header className="h-14 grid grid-cols-4 md:grid-cols-12 border-b border-[#d8d6d0]">
        <div className="col-span-2 md:col-span-3 flex items-center px-5 md:px-8 border-r border-[#d8d6d0]"><Wordmark /></div>
        <div className="hidden md:flex md:col-span-6 items-center px-5 mono text-[11px] tracking-[0.08em] text-[#52524e]">
          {user?.primaryEmailAddress?.emailAddress}
        </div>
        <div className="col-span-2 md:col-span-3 flex items-center justify-center gap-3 border-l border-[#d8d6d0]">
          <ThemeToggle compact />
          <button onClick={() => signOut({ redirectUrl: basePath || '/' })} className="h-full flex items-center justify-center gap-2 mono text-[11px] tracking-[0.08em] cell-invert" data-testid="button-sign-out">
            <LogOut size={13} /> SIGN OUT
          </button>
        </div>
      </header>
      <div className="grid grid-cols-4 md:grid-cols-12 grid-guides min-h-[calc(100dvh-56px)]">
        <div className="relative z-10 col-span-4 md:col-span-5 px-5 md:px-8 py-10 md:py-16 md:border-r border-[#d8d6d0]">
          <div className="eyebrow">Onboarding / One institution per account</div>
          <h1 className="text-[44px] md:text-[72px] font-extrabold tracking-[-0.055em] leading-[0.9] mt-6">
            {mode === 'join' ? <>Enter your<br />campus.</> : <>Provision a<br /><span className="text-[#ff3b00]">campus.</span></>}
          </h1>
          <p className="text-[16px] leading-[1.55] text-[#3a3a37] mt-6 max-w-[40ch]">
            {mode === 'join'
              ? 'Your faculty or admin issued you a join code. It decides which institution you see and the role you start with.'
              : 'You become the founding admin. Next, you will generate invite codes for students and faculty.'}
          </p>
          <ol className="mt-10 border-t border-[#111] mono text-[12px]">
            {(mode === 'join'
              ? ['Verify the code', 'Confirm your name', 'Arrive in workspace']
              : ['Name the institution', 'Set the domain', 'Set up venues', 'Issue invite codes']
            ).map((s, i) => (
              <li key={s} className="flex gap-4 py-3 border-b border-[#d8d6d0]"><span className="text-[#ff3b00]">{`0${i + 1}`}</span>{s.toUpperCase()}</li>
            ))}
          </ol>
        </div>
        <div className="relative z-10 col-span-4 md:col-span-7 px-5 md:px-8 py-10 md:py-16 flex justify-center md:justify-start">
          <div className="w-full max-w-[520px] bg-white border border-[#111]">
            <div className="grid grid-cols-2 border-b border-[#111]">
              {(['join', 'create'] as const).map((m) => (
                <button key={m} onClick={() => setMode(m)}
                  className={`h-12 mono text-[11.5px] tracking-[0.08em] snap ${mode === m ? 'bg-[#111] text-white' : 'hover:bg-[#f6f5f0]'} ${m === 'create' ? 'border-l border-[#111]' : ''}`}
                  data-testid={`tab-${m}`}>
                  {m === 'join' ? 'A / JOIN WITH CODE' : 'B / CREATE INSTITUTION'}
                </button>
              ))}
            </div>
            <div className="p-5 md:p-8">
              {mode === 'join'
                ? <JoinForm key="join" defaultName={defaultName} defaultCode={pending.code} />
                : <CreateForm key="create" defaultName={defaultName} />}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function Onboarding() {
  return (
    <RequireAccount>
      {(a) => (a.member ? <Redirect to="/workspace" /> : <OnboardingInner />)}
    </RequireAccount>
  );
}
