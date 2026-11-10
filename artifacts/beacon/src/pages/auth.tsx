import { SignIn, SignUp } from '@clerk/react';
import { ThemeToggle } from '@/components/theme-toggle';
import { Link } from 'wouter';
import { ArrowLeft } from 'lucide-react';
import { Wordmark } from '@/components/brand';
import { readIntent } from '@/lib/beacon';

const basePath = import.meta.env.BASE_URL.replace(/\/$/, '');

function AuthFrame({ index, title, kicker, children }: { index: string; title: string; kicker: string; children: React.ReactNode }) {
  const { intent, code } = readIntent();
  return (
    <div className="min-h-[100dvh] bg-[#f6f5f0] grid grid-cols-4 md:grid-cols-12">
      <aside className="col-span-4 md:col-span-5 border-b md:border-b-0 md:border-r border-[#d8d6d0] flex flex-col grid-guides">
        <div className="relative z-10 h-14 flex items-center justify-between px-5 md:px-8 border-b border-[#d8d6d0]">
          <Wordmark />
          <div className="flex items-center gap-3">
            <ThemeToggle compact />
            <Link href="/" className="mono text-[11px] tracking-[0.08em] flex items-center gap-2 hover:text-[#ff3b00] snap" data-testid="link-back-home">
              <ArrowLeft size={13} /> INDEX
            </Link>
          </div>
        </div>
        <div className="relative z-10 flex-1 px-5 md:px-8 py-10 md:py-16 flex flex-col justify-between gap-10">
          <div>
            <div className="mono text-[64px] md:text-[120px] font-bold leading-none tracking-[-0.06em] text-[#ff3b00]">{index}</div>
            <h1 className="text-[36px] md:text-[56px] font-extrabold tracking-[-0.05em] leading-[0.92] mt-6 max-w-[11ch]">{title}</h1>
            <p className="text-[16px] leading-[1.55] text-[#3a3a37] mt-5 max-w-[38ch]">{kicker}</p>
          </div>
          {intent && (
            <div className="border border-[#111] bg-white" data-testid="panel-pending-intent">
              <div className="bg-[#111] text-white mono text-[11px] tracking-[0.1em] px-4 py-2">QUEUED AFTER AUTHENTICATION</div>
              <div className="px-4 py-3 flex items-center justify-between gap-4">
                <span className="font-semibold">{intent === 'join' ? 'Join institution' : 'Create institution space'}</span>
                {intent === 'join' && code && <span className="mono text-[14px] tracking-[0.14em] text-[#ff3b00]">{code}</span>}
              </div>
            </div>
          )}
        </div>
      </aside>
      <main className="col-span-4 md:col-span-7 flex items-center justify-center px-4 py-10">{children}</main>
    </div>
  );
}

export function SignInPage() {
  return (
    <AuthFrame index="↳" title="Return to your campus." kicker="Sign in to reach your institution workspace. Your access is tied to the code you joined with.">
      <SignIn routing="path" path={`${basePath}/sign-in`} signUpUrl={`${basePath}/sign-up`} fallbackRedirectUrl={`${basePath}/workspace`} />
    </AuthFrame>
  );
}

export function SignUpPage() {
  return (
    <AuthFrame index="+" title="Create your Beacon account." kicker="One account, one institution. After this step you will enter your join code or provision a new campus space.">
      <SignUp routing="path" path={`${basePath}/sign-up`} signInUrl={`${basePath}/sign-in`} fallbackRedirectUrl={`${basePath}/onboarding`} />
    </AuthFrame>
  );
}
