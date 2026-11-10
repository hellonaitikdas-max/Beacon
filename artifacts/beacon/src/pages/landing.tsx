import { useState } from 'react';
import { Link, useLocation } from 'wouter';
import { ArrowRight, ArrowUpRight, Check, Lock } from 'lucide-react';
import { useValidateInvite } from '@workspace/api-client-react';
import type { InviteValidation } from '@workspace/api-client-react';
import { Mark, SystemStatus, Wordmark } from '@/components/brand';
import { ThemeToggle } from '@/components/theme-toggle';
import { errMessage, storeCreateIntent, storePendingCode } from '@/lib/beacon';

const INDEX = [
  { id: 'purpose', n: '01', label: 'Purpose' },
  { id: 'timetable', n: '02', label: 'Timetable' },
  { id: 'governance', n: '03', label: 'Governance' },
  { id: 'access', n: '04', label: 'Access' },
];

function IndexBar() {
  return (
    <header className="sticky top-0 z-40 bg-[#f6f5f0] border-b border-[#d8d6d0]">
      <div className="grid grid-cols-4 md:grid-cols-12 h-14 items-stretch">
        <div className="col-span-2 md:col-span-3 flex items-center px-5 md:px-8 border-r border-[#d8d6d0]">
          <Wordmark />
        </div>
        <div className="hidden md:flex md:col-span-3 items-center px-5 border-r border-[#d8d6d0] gap-5">
          <SystemStatus />
        </div>
        <nav className="hidden md:flex md:col-span-4 items-stretch">
          {INDEX.map((i) => (
            <a key={i.id} href={`#${i.id}`} className="flex-1 flex items-center justify-center mono text-[11px] tracking-[0.08em] border-r border-[#d8d6d0] cell-invert" data-testid={`link-index-${i.id}`}>
              <span className="text-[#ff3b00] mr-1.5">{i.n}</span>
              {i.label.toUpperCase()}
            </a>
          ))}
        </nav>
        <div className="col-span-2 md:col-span-2 flex items-stretch">
          <div className="flex items-center px-2 border-r border-[#d8d6d0]"><ThemeToggle compact /></div>
          <Link href="/sign-in" className="flex-1 flex items-center justify-center mono text-[11px] tracking-[0.08em] border-r border-[#d8d6d0] cell-invert" data-testid="link-sign-in">
            SIGN IN
          </Link>
          <a href="#access" className="flex-1 flex items-center justify-center mono text-[11px] tracking-[0.08em] bg-[#ff3b00] text-white snap hover:bg-[#111]" data-testid="link-access">
            ACCESS
          </a>
        </div>
      </div>
      <div className="md:hidden flex items-center justify-between px-5 h-8 border-t border-[#d8d6d0]">
        <SystemStatus />
        <span className="mono text-[10px] tracking-[0.08em] text-[#52524e]">TENANT ISOLATED</span>
      </div>
    </header>
  );
}

function AccessTerminal() {
  const [, setLocation] = useLocation();
  const [code, setCode] = useState('');
  const [result, setResult] = useState<InviteValidation | null>(null);
  const validate = useValidateInvite();
  const clean = code.trim().toUpperCase();
  const tooShort = clean.length < 6;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (tooShort) return;
    setResult(null);
    validate.mutate(
      { data: { code: clean } },
      { onSuccess: (r) => setResult(r) },
    );
  };

  const proceed = () => {
    storePendingCode(clean);
    setLocation('/sign-up');
  };

  return (
    <div className="bg-white border border-[#111] snap-in" data-testid="panel-access-terminal">
      <div className="flex items-center justify-between bg-[#111] text-[#f6f5f0] px-5 h-10">
        <span className="mono text-[11px] tracking-[0.1em]">ACCESS TERMINAL</span>
        <span className="mono text-[11px] tracking-[0.1em] text-[#ff3b00]">T-01</span>
      </div>
      <form onSubmit={submit} className="p-5 md:p-6 space-y-4">
        <label className="eyebrow block" htmlFor="landing-code">Institution join code</label>
        <input
          id="landing-code"
          className="field field-code h-14"
          placeholder="XXXXXXXX"
          value={code}
          maxLength={32}
          disabled={validate.isPending}
          autoComplete="off"
          spellCheck={false}
          onChange={(e) => {
            setCode(e.target.value.replace(/[^a-zA-Z0-9-]/g, ''));
            setResult(null);
            validate.reset();
          }}
          data-testid="input-landing-code"
        />
        {!result && (
          <button type="submit" className="btn btn-ink w-full" disabled={tooShort || validate.isPending} data-testid="button-validate-code">
            <span>{validate.isPending ? 'Verifying code' : 'Verify code'}</span>
            <ArrowRight size={16} />
          </button>
        )}
        {validate.isError && (
          <div className="border-l-4 border-[#d9232e] bg-[#fbeeee] px-3 py-2.5 text-[13.5px] text-[#8e1219]" data-testid="text-code-error">
            {errMessage(validate.error, 'That code is not active. Check with your faculty.')}
          </div>
        )}
        {result && (
          <div className="snap-in space-y-3" data-testid="panel-code-valid">
            <div className="border border-[#008a4b]">
              <div className="bg-[#008a4b] text-white mono text-[11px] tracking-[0.1em] px-3 py-1.5 flex items-center gap-2">
                <Check size={13} /> CODE VERIFIED
              </div>
              <div className="px-3 py-3">
                <div className="text-[18px] font-bold tracking-tight leading-tight" data-testid="text-valid-institution">{result.institutionName}</div>
                <div className="mono text-[11px] text-[#52524e] mt-1 uppercase tracking-[0.08em]">Grants role: {result.roleAssigned}</div>
              </div>
            </div>
            <button type="button" onClick={proceed} className="btn btn-signal w-full" data-testid="button-continue-signup">
              <span>Continue to sign up</span>
              <ArrowRight size={16} />
            </button>
          </div>
        )}
        <p className="text-[12.5px] text-[#52524e] leading-relaxed">
          Codes are issued by your faculty or campus admin. Without one, no institution space is visible to you.
        </p>
      </form>
      <button
        type="button"
        onClick={() => { storeCreateIntent(); setLocation('/sign-up'); }}
        className="w-full border-t border-[#d8d6d0] px-5 md:px-6 py-4 flex items-center justify-between text-left cell-invert"
        data-testid="button-provision-campus"
      >
        <span>
          <span className="eyebrow block">Faculty / Admin</span>
          <span className="text-[15px] font-semibold">Provision a new campus space</span>
        </span>
        <ArrowUpRight size={18} />
      </button>
    </div>
  );
}

const SYSTEMS = [
  {
    n: '01',
    title: 'Verified Event Timetable',
    body: 'Organisers submit, faculty approve, reject or request changes, and members search one approved campus schedule. Nothing is announced until someone accountable has signed off. Members bookmark approved events and open a prefilled Google Calendar draft they confirm themselves.',
    meta: ['SUBMIT', 'APPROVAL', 'SEARCH', 'SAVE'],
    status: 'BOARDING',
  },
  {
    n: '02',
    title: 'Team Formation Matrix',
    body: 'Structured role openings for internal and external hackathons. Every slot carries an explicit status label, so no request disappears into a scrollback.',
    meta: ['ROLES', 'APPLY', 'EXTERNAL'],
    status: 'SCHEDULED',
  },
  {
    n: '03',
    title: 'Code-Gated Travel Dispatch',
    body: 'Verified peer-to-peer route matching with seat and budget coordination in INR. Only people who entered your campus code can see a route.',
    meta: ['ROUTES', 'SEATS', '₹ BUDGET'],
    status: 'SCHEDULED',
  },
];

const MATRIX: { area: string; member: string; organiser: string; faculty: string }[] = [
  { area: 'Institution space', member: 'Join via invite code', organiser: 'Join via invite code', faculty: 'Create space, generate codes' },
  { area: 'Internal events', member: 'Browse, register, save', organiser: 'Submit and manage own events', faculty: 'Approve, reject, request edits' },
  { area: 'Teams & external', member: 'Create teams, apply', organiser: 'Post external events', faculty: 'Moderate flagged listings' },
  { area: 'Travel & community', member: 'Post routes, chat', organiser: 'Post routes, chat', faculty: 'Moderate, manage directory' },
];

export default function Landing() {
  const [, setLocation] = useLocation();
  return (
    <div className="min-h-[100dvh] bg-[#f6f5f0] text-[#111]">
      <IndexBar />

      {/* 00 HERO */}
      <section className="grid-guides border-b border-[#d8d6d0]">
        <div className="relative z-10 grid grid-cols-4 md:grid-cols-12">
          <div className="col-span-4 md:col-span-8 px-5 md:px-8 pt-10 md:pt-16 pb-12 md:pb-20 md:border-r border-[#d8d6d0]">
            <div className="flex items-center gap-4 mb-10 md:mb-16">
              <span className="mono text-[11px] tracking-[0.1em] text-[#ff3b00]">00</span>
              <span className="h-px w-10 bg-[#111]" />
              <span className="eyebrow">The signal in the noise</span>
            </div>
            <h1 className="font-extrabold tracking-[-0.055em] leading-[0.86] text-[clamp(3.2rem,9.4vw,9.2rem)]">
              <span className="block text-[#b9b7af] line-through decoration-[#ff3b00] decoration-[6px] md:decoration-[10px]">47 groups.</span>
              <span className="block">One campus.</span>
              <span className="block text-[#ff3b00]">Verified.</span>
            </h1>
            <div className="grid grid-cols-4 md:grid-cols-8 gap-x-5 mt-10 md:mt-14">
              <p className="col-span-4 md:col-span-5 text-[17px] md:text-[19px] leading-[1.5] text-[#2a2a28]">
                Beacon replaces the unmoderated chat-group sprawl of college life with a private, code-gated
                workspace for your institution. Announcements stay findable. Students enter with a code
                issued by their campus.
              </p>
              <dl className="col-span-4 md:col-span-3 mt-8 md:mt-0 border-t border-[#111] mono text-[11.5px]">
                {[
                  ['ENTRY', 'Invite code only'],
                  ['SCOPE', 'One institution'],
                  ['LEAKAGE', 'Zero cross-campus'],
                ].map(([k, v]) => (
                  <div key={k} className="flex justify-between py-2.5 border-b border-[#d8d6d0]">
                    <dt className="text-[#52524e] tracking-[0.08em]">{k}</dt>
                    <dd className="font-semibold">{v}</dd>
                  </div>
                ))}
              </dl>
            </div>
          </div>
          <div className="col-span-4 md:col-span-4 px-5 md:px-8 pb-12 md:py-16 flex flex-col justify-end">
            <AccessTerminal />
          </div>
        </div>
      </section>

      {/* MARQUEE */}
      <div className="overflow-hidden bg-[#111] text-[#f6f5f0] border-b border-[#111]" aria-hidden="true">
        <div className="ticker flex whitespace-nowrap py-3 w-max">
          {Array.from({ length: 2 }).map((_, k) => (
            <div key={k} className="flex">
              {['NO FORWARDS', 'NO SPAM', 'NO STRANGERS', 'FACULTY VERIFIED', 'CODE GATED', 'ONE TIMETABLE', 'TENANT ISOLATED', 'CLEAR WAYFINDING'].map((t) => (
                <span key={t + k} className="mono text-[12px] tracking-[0.14em] px-6 flex items-center gap-6">
                  {t}<span className="w-1.5 h-1.5 bg-[#ff3b00]" />
                </span>
              ))}
            </div>
          ))}
        </div>
      </div>

      {/* 01 PURPOSE */}
      <section id="purpose" className="grid-guides border-b border-[#d8d6d0]">
        <div className="relative z-10 grid grid-cols-4 md:grid-cols-12">
          <div className="col-span-4 md:col-span-3 px-5 md:px-8 pt-14 md:pt-20 md:border-r border-[#d8d6d0]">
            <div className="mono text-[64px] md:text-[96px] font-bold leading-none tracking-[-0.06em] text-[#ff3b00]">01</div>
            <div className="eyebrow mt-3">Purpose</div>
          </div>
          <div className="col-span-4 md:col-span-9 px-5 md:px-8 pt-8 md:pt-20 pb-14 md:pb-20">
            <h2 className="text-[clamp(2rem,4.6vw,4.2rem)] font-bold tracking-[-0.045em] leading-[0.95] max-w-[16ch]">
              The hackathon notice was posted. Then buried under 312 replies.
            </h2>
            <div className="grid grid-cols-4 md:grid-cols-9 border-t border-[#111] mt-12">
              {[
                { k: 'Problem', h: 'Fragmented', b: 'Dozens of chat groups, no moderation, no ownership. Important notices die between cab requests and forwards.' },
                { k: 'Answer', h: 'Code-gated', b: 'Each institution gets its own private space. You enter only with a code your faculty generated.' },
                { k: 'Guarantee', h: 'Isolated', b: 'Every record is scoped to one institution. A student at one campus never sees another campus’s data.' },
              ].map((c, i) => (
                <div key={c.k} className={`col-span-4 md:col-span-3 py-7 md:pr-6 border-b md:border-b-0 border-[#d8d6d0] ${i > 0 ? 'md:pl-6 md:border-l' : ''}`}>
                  <div className="mono text-[11px] tracking-[0.1em] text-[#52524e]">{`0${i + 1} / ${c.k.toUpperCase()}`}</div>
                  <div className="text-[28px] font-bold tracking-[-0.03em] mt-4">{c.h}</div>
                  <p className="text-[15px] leading-[1.55] text-[#3a3a37] mt-3">{c.b}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* 02 TIMETABLE */}
      <section id="timetable" className="border-b border-[#d8d6d0] bg-[#f6f5f0]">
        <div className="grid grid-cols-4 md:grid-cols-12 border-b border-[#111]">
          <div className="col-span-4 md:col-span-3 px-5 md:px-8 pt-14 md:pt-20 pb-6 md:border-r border-[#d8d6d0]">
            <div className="mono text-[64px] md:text-[96px] font-bold leading-none tracking-[-0.06em] text-[#ff3b00]">02</div>
            <div className="eyebrow mt-3">Timetable</div>
          </div>
          <div className="col-span-4 md:col-span-9 px-5 md:px-8 pt-4 md:pt-20 pb-10">
            <h2 className="text-[clamp(2rem,4.6vw,4.2rem)] font-bold tracking-[-0.045em] leading-[0.95] max-w-[18ch]">
              A system departure board for campus life.
            </h2>
            <p className="mt-6 text-[16px] leading-[1.55] text-[#3a3a37] max-w-[56ch]">
              Beacon ships in planned stages. Institution spaces, invite codes, roles and the verified event timetable are boarding now.
              The modules below are on the board, scheduled for upcoming releases.
            </p>
          </div>
        </div>
        {/* header row */}
        <div className="hidden md:grid grid-cols-12 bg-[#111] text-[#f6f5f0] mono text-[11px] tracking-[0.1em]">
          <div className="col-span-1 px-8 py-2.5">NO.</div>
          <div className="col-span-4 px-5 py-2.5 border-l border-[#333]">MODULE</div>
          <div className="col-span-5 px-5 py-2.5 border-l border-[#333]">DESCRIPTION</div>
          <div className="col-span-2 px-5 py-2.5 border-l border-[#333]">STATUS</div>
        </div>
        <div className="grid grid-cols-4 md:grid-cols-12 border-b border-[#d8d6d0] bg-white">
          <div className="col-span-1 px-5 md:px-8 py-6 mono text-[13px] font-semibold text-[#ff3b00]">00</div>
          <div className="col-span-3 md:col-span-4 px-0 md:px-5 py-6 md:border-l border-[#d8d6d0]">
            <div className="text-[22px] md:text-[26px] font-bold tracking-[-0.03em] leading-tight">Institution Space &amp; Invite Codes</div>
          </div>
          <div className="col-span-4 md:col-span-5 px-5 py-2 md:py-6 md:border-l border-[#d8d6d0] text-[15px] leading-[1.55] text-[#3a3a37]">
            Faculty create a private campus, issue alphanumeric join codes, and assign roles. Students join only with an active code.
          </div>
          <div className="col-span-4 md:col-span-2 px-5 py-5 md:py-6 md:border-l border-[#d8d6d0]">
            <span className="mono inline-flex items-center gap-2 h-7 px-2.5 text-[11px] font-semibold tracking-[0.1em] bg-[#008a4b] text-white">
              <span className="w-1.5 h-1.5 bg-white blink" /> BOARDING
            </span>
          </div>
        </div>
        {SYSTEMS.map((s) => (
          <div key={s.n} className="grid grid-cols-4 md:grid-cols-12 border-b border-[#d8d6d0] cell-invert group">
            <div className="col-span-1 px-5 md:px-8 py-6 mono text-[13px] font-semibold text-[#ff3b00]">{s.n}</div>
            <div className="col-span-3 md:col-span-4 px-0 md:px-5 py-6 md:border-l border-[#d8d6d0] group-hover:border-[#333]">
              <div className="text-[22px] md:text-[26px] font-bold tracking-[-0.03em] leading-tight">{s.title}</div>
              <div className="flex flex-wrap gap-1.5 mt-3">
                {s.meta.map((m) => (
                  <span key={m} className="mono text-[10px] tracking-[0.1em] border border-current px-1.5 py-0.5 opacity-70">{m}</span>
                ))}
              </div>
            </div>
            <div className="col-span-4 md:col-span-5 px-5 py-2 md:py-6 md:border-l border-[#d8d6d0] group-hover:border-[#333] text-[15px] leading-[1.55] muted-ink text-[#3a3a37]">{s.body}</div>
            <div className="col-span-4 md:col-span-2 px-5 py-5 md:py-6 md:border-l border-[#d8d6d0] group-hover:border-[#333]">
              {s.status === 'BOARDING' ? (
                <span className="mono inline-flex items-center gap-2 h-7 px-2.5 text-[11px] font-semibold tracking-[0.1em] bg-[#008a4b] text-white"><span className="w-1.5 h-1.5 bg-white blink" /> BOARDING</span>
              ) : (
                <span className="mono inline-flex items-center h-7 px-2.5 text-[11px] font-semibold tracking-[0.1em] bg-[#e5a000] text-[#111]">{s.status}</span>
              )}
            </div>
          </div>
        ))}
      </section>

      {/* 03 GOVERNANCE */}
      <section id="governance" className="grid-guides border-b border-[#d8d6d0]">
        <div className="relative z-10 grid grid-cols-4 md:grid-cols-12">
          <div className="col-span-4 md:col-span-3 px-5 md:px-8 pt-14 md:pt-20 md:border-r border-[#d8d6d0]">
            <div className="mono text-[64px] md:text-[96px] font-bold leading-none tracking-[-0.06em] text-[#ff3b00]">03</div>
            <div className="eyebrow mt-3">Governance</div>
            <p className="mt-8 text-[14px] leading-[1.6] text-[#52524e] max-w-[30ch] hidden md:block">
              Organiser is a mode a student can switch on. Faculty and Admin are granted by the institution, never self-assigned.
            </p>
          </div>
          <div className="col-span-4 md:col-span-9 px-5 md:px-8 pt-8 md:pt-20 pb-14 md:pb-20">
            <h2 className="text-[clamp(2rem,4.6vw,4.2rem)] font-bold tracking-[-0.045em] leading-[0.95] max-w-[18ch]">
              Everyone knows exactly what they can do.
            </h2>
            <div className="mt-12 overflow-x-auto">
              <table className="w-full min-w-[640px] border-collapse text-left">
                <thead>
                  <tr className="border-y border-[#111]">
                    <th className="mono text-[11px] tracking-[0.1em] font-medium text-[#52524e] py-3 pr-4 w-[22%]">AREA</th>
                    <th className="py-3 px-4 w-[26%]"><span className="mono text-[11px] tracking-[0.1em] bg-[#111] text-white px-2 py-1">MEMBER</span></th>
                    <th className="py-3 px-4 w-[26%]"><span className="mono text-[11px] tracking-[0.1em] bg-[#ff3b00] text-white px-2 py-1">ORGANISER</span></th>
                    <th className="py-3 px-4 w-[26%]"><span className="mono text-[11px] tracking-[0.1em] bg-[#0047ff] text-white px-2 py-1">FACULTY / ADMIN</span></th>
                  </tr>
                </thead>
                <tbody>
                  {MATRIX.map((r) => (
                    <tr key={r.area} className="border-b border-[#d8d6d0] cell-invert">
                      <td className="py-4 pr-4 font-semibold text-[15px]">{r.area}</td>
                      <td className="py-4 px-4 text-[14px]">{r.member}</td>
                      <td className="py-4 px-4 text-[14px]">{r.organiser}</td>
                      <td className="py-4 px-4 text-[14px]">{r.faculty}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="grid grid-cols-4 md:grid-cols-9 mt-10 gap-px bg-[#d8d6d0] border border-[#d8d6d0]">
              {[
                ['A', 'Founder admin', 'Whoever provisions the campus becomes its first admin, and cannot demote themselves.'],
                ['B', 'Server-enforced', 'Role checks live on the server. The interface only reflects what you are allowed.'],
                ['C', 'Revocable', 'Any code can be revoked instantly. Usage is counted against a fixed ceiling.'],
              ].map(([k, h, b]) => (
                <div key={k} className="col-span-4 md:col-span-3 bg-[#f6f5f0] p-5">
                  <div className="flex items-center gap-3">
                    <span className="mono w-7 h-7 flex items-center justify-center bg-[#111] text-white text-[12px]">{k}</span>
                    <span className="font-semibold">{h}</span>
                  </div>
                  <p className="text-[14px] leading-[1.55] text-[#3a3a37] mt-3">{b}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* 04 ACCESS */}
      <section id="access" className="bg-[#ff3b00] text-white">
        <div className="grid grid-cols-4 md:grid-cols-12">
          <div className="col-span-4 md:col-span-3 px-5 md:px-8 pt-14 md:pt-20 md:border-r border-white/30">
            <div className="mono text-[64px] md:text-[96px] font-bold leading-none tracking-[-0.06em] text-[#111]">04</div>
            <div className="mono text-[11px] tracking-[0.1em] mt-3">TERMINAL ACCESS</div>
          </div>
          <div className="col-span-4 md:col-span-9 px-5 md:px-8 pt-8 md:pt-20 pb-14 md:pb-24">
            <h2 className="text-[clamp(2.6rem,7vw,6.8rem)] font-extrabold tracking-[-0.055em] leading-[0.88]">
              Leave the noise.<br />Enter your campus.
            </h2>
            <div className="grid grid-cols-4 md:grid-cols-9 mt-14 border-t border-white/40">
              <a href="#top-terminal" onClick={(e) => { e.preventDefault(); window.scrollTo({ top: 0, behavior: 'smooth' }); setTimeout(() => document.getElementById('landing-code')?.focus(), 350); }}
                className="col-span-4 md:col-span-5 group flex items-end justify-between py-8 md:pr-8 border-b md:border-b-0 md:border-r border-white/40 snap hover:bg-[#111] hover:px-6"
                data-testid="button-cta-join">
                <span>
                  <span className="mono text-[11px] tracking-[0.1em] block opacity-80">FOR STUDENTS</span>
                  <span className="block text-[28px] md:text-[40px] font-bold tracking-[-0.035em] leading-none mt-3">Enter Student Join Code</span>
                </span>
                <ArrowRight className="shrink-0" size={32} />
              </a>
              <button type="button" onClick={() => { storeCreateIntent(); setLocation('/sign-up'); }}
                className="col-span-4 md:col-span-4 text-left group flex items-end justify-between py-8 md:pl-8 snap hover:bg-[#111] hover:px-6"
                data-testid="button-cta-create">
                <span>
                  <span className="mono text-[11px] tracking-[0.1em] block opacity-80">FACULTY / ADMIN</span>
                  <span className="block text-[28px] md:text-[40px] font-bold tracking-[-0.035em] leading-none mt-3">Create Institution Space</span>
                </span>
                <ArrowUpRight className="shrink-0" size={32} />
              </button>
            </div>
          </div>
        </div>
      </section>

      <footer className="bg-[#111] text-[#f6f5f0]">
        <div className="grid grid-cols-4 md:grid-cols-12 border-b border-[#2a2a2a]">
          <div className="col-span-4 md:col-span-6 px-5 md:px-8 py-10 flex items-center gap-4">
            <Mark size={40} />
            <div>
              <div className="text-[28px] font-bold tracking-[-0.04em] leading-none">Beacon</div>
              <div className="mono text-[11px] tracking-[0.1em] text-[#8a8983] mt-2">VERIFIED INSTITUTIONAL WORKSPACE</div>
            </div>
          </div>
          <div className="col-span-2 md:col-span-3 px-5 md:px-8 py-10 md:border-l border-[#2a2a2a] mono text-[11px] tracking-[0.08em] space-y-2">
            {INDEX.map((i) => (
              <a key={i.id} href={`#${i.id}`} className="block hover:text-[#ff3b00] snap">{i.n} {i.label.toUpperCase()}</a>
            ))}
          </div>
          <div className="col-span-2 md:col-span-3 px-5 md:px-8 py-10 border-l border-[#2a2a2a] mono text-[11px] tracking-[0.08em] space-y-2">
            <Link href="/sign-in" className="block hover:text-[#ff3b00] snap">SIGN IN</Link>
            <Link href="/sign-up" className="block hover:text-[#ff3b00] snap">SIGN UP</Link>
            <span className="flex items-center gap-2 text-[#8a8983]"><Lock size={11} /> CODE GATED</span>
          </div>
        </div>
        <div className="px-5 md:px-8 py-4 flex flex-wrap justify-between gap-3 mono text-[10.5px] tracking-[0.08em] text-[#8a8983]">
          <span>BUILT FOR CONSTRUCT 2.0 / REPLIT x NST</span>
          <SystemStatus />
        </div>
      </footer>
    </div>
  );
}
