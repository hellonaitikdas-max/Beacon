import type { ReactNode } from 'react';
import { Redirect } from 'wouter';
import { useAuth } from '@clerk/react';
import { useGetMe, getGetMeQueryKey } from '@workspace/api-client-react';
import type { Account, Member, Institution } from '@workspace/api-client-react';
import { Mark, ErrorPanel } from '@/components/brand';
import { errMessage, errStatus } from '@/lib/beacon';

export function FullLoader({ label = 'Loading' }: { label?: string }) {
  return (
    <div className="min-h-[100dvh] bg-[#f6f5f0] flex items-center justify-center" data-testid="status-loading">
      <div className="w-[260px]">
        <div className="flex items-center gap-3"><Mark size={22} /><span className="mono text-[11px] tracking-[0.12em]">{label.toUpperCase()}</span></div>
        <div className="h-px bg-[#d8d6d0] mt-4 overflow-hidden"><div className="h-px w-1/3 bg-[#ff3b00] ticker" /></div>
      </div>
    </div>
  );
}

export function useAccount() {
  const { isLoaded, isSignedIn } = useAuth();
  const q = useGetMe({ query: { queryKey: getGetMeQueryKey(), enabled: !!isSignedIn, refetchInterval: 15000 } });
  return { isLoaded, isSignedIn, ...q };
}

/** Signed in + resolved account. Renders children with the account. */
export function RequireAccount({ children }: { children: (a: Account) => ReactNode }) {
  const { isLoaded, isSignedIn, data, isLoading, error, refetch } = useAccount();
  if (!isLoaded) return <FullLoader label="Authenticating" />;
  if (!isSignedIn) return <Redirect to="/sign-in" />;
  if (isLoading || !data) {
    if (error) {
      if (errStatus(error) === 401) return <Redirect to="/sign-in" />;
      return (
        <div className="min-h-[100dvh] bg-[#f6f5f0] flex items-center justify-center p-5">
          <div className="w-full max-w-xl"><ErrorPanel message={errMessage(error, 'Could not load your account.')} onRetry={() => refetch()} /></div>
        </div>
      );
    }
    return <FullLoader label="Resolving account" />;
  }
  return <>{children(data)}</>;
}

/** Signed in with a membership. */
export function RequireMember({ children }: { children: (m: Member, i: Institution) => ReactNode }) {
  return (
    <RequireAccount>
      {(a) => (a.member && a.institution ? children(a.member, a.institution) : <Redirect to="/onboarding" />)}
    </RequireAccount>
  );
}
