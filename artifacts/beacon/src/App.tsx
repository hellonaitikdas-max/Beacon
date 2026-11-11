import { useEffect, useRef, type ReactNode } from 'react';
import { ClerkProvider, Show, useClerk } from '@clerk/react';
import { publishableKeyFromHost } from '@clerk/react/internal';
import { shadcn } from '@clerk/themes';
import { QueryClient, QueryClientProvider, useQueryClient } from '@tanstack/react-query';
import { Link, Redirect, Route, Switch, useLocation, Router as WouterRouter } from 'wouter';
import { ErrorBoundary } from '@/components/error-boundary';
import { Toaster } from '@/components/ui/toaster';
import { TooltipProvider } from '@/components/ui/tooltip';
import Landing from '@/pages/landing';
import { SignInPage, SignUpPage } from '@/pages/auth';
import Onboarding from '@/pages/onboarding';
import Overview from '@/pages/workspace/overview';
import Invites from '@/pages/workspace/invites';
import Members from '@/pages/workspace/members';
import Profile from '@/pages/workspace/profile';
import Discover from '@/pages/workspace/discover';
import MyEvents from '@/pages/workspace/my-events';
import Review from '@/pages/workspace/review';
import SavedEvents from '@/pages/workspace/saved-events';
import EventDetail from '@/pages/workspace/event-detail';
import MyRegistrations from '@/pages/workspace/my-registrations';
import Participants from '@/pages/workspace/participants';
import Teams from '@/pages/workspace/teams';
import ExternalEvents from '@/pages/workspace/external-events';
import TeamDetail from '@/pages/workspace/team-detail';
import Travel from '@/pages/workspace/travel';
import TravelDetail from '@/pages/workspace/travel-detail';
import Community from '@/pages/workspace/community';
import Groups from '@/pages/workspace/groups';
import Opportunities from '@/pages/workspace/opportunities';
import Venues from '@/pages/workspace/venues';
import { EditEvent, NewEvent } from '@/pages/workspace/event-form-pages';
import { RequireMember } from '@/components/gates';
import { Restricted, WorkspaceShell } from '@/components/workspace-shell';
import { canManage } from '@/lib/beacon';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: (count, err) => {
        const s = (err as { status?: number })?.status;
        if (s === 401 || s === 403 || s === 404) return false;
        return count < 2;
      },
    },
  },
});

const clerkPubKey = publishableKeyFromHost(
  window.location.hostname,
  import.meta.env.VITE_CLERK_PUBLISHABLE_KEY,
);

const clerkProxyUrl = import.meta.env.VITE_CLERK_PROXY_URL;

const basePath = import.meta.env.BASE_URL.replace(/\/$/, '');

function stripBase(path: string): string {
  return basePath && path.startsWith(basePath)
    ? path.slice(basePath.length) || '/'
    : path;
}

if (!clerkPubKey) {
  throw new Error('Missing VITE_CLERK_PUBLISHABLE_KEY in .env file');
}

const clerkAppearance = {
  theme: shadcn,
  cssLayerName: 'clerk',
  options: {
    logoPlacement: 'inside' as const,
    logoLinkUrl: basePath || '/',
    logoImageUrl: `${window.location.origin}${basePath}/logo.svg`,
  },
  variables: {
    colorPrimary: '#FF3B00',
    colorForeground: 'var(--beacon-ink)',
    colorMutedForeground: 'var(--beacon-graphite)',
    colorDanger: '#D9232E',
    colorBackground: 'var(--beacon-chalk)',
    colorInput: 'var(--beacon-chalk)',
    colorInputForeground: 'var(--beacon-ink)',
    colorNeutral: 'var(--beacon-ink)',
    fontFamily: "'Inter', sans-serif",
    borderRadius: '0px',
  },
  elements: {
    rootBox: 'w-full flex justify-center',
    cardBox: 'bg-white rounded-none border border-[#111111] !shadow-none w-[440px] max-w-full overflow-hidden',
    card: '!shadow-none !border-0 !bg-transparent !rounded-none',
    footer: '!shadow-none !border-0 !bg-transparent !rounded-none border-t border-[#D8D6D0]',
    headerTitle: 'text-[#111111] text-[26px] font-extrabold tracking-[-0.04em]',
    headerSubtitle: 'text-[#52524E] text-[14px]',
    socialButtonsBlockButtonText: 'text-[#111111] font-medium',
    formFieldLabel: "text-[#52524E] uppercase text-[11px] tracking-[0.08em] font-['JetBrains_Mono',monospace]",
    footerActionLink: 'text-[#FF3B00] font-semibold',
    footerActionText: 'text-[#52524E]',
    dividerText: "text-[#52524E] uppercase text-[11px] font-['JetBrains_Mono',monospace]",
    identityPreviewEditButton: 'text-[#FF3B00]',
    formFieldSuccessText: 'text-[#008A4B]',
    alertText: 'text-[#8E1219]',
    logoBox: 'justify-start h-10',
    logoImage: 'h-10 w-10',
    socialButtonsBlockButton: 'rounded-none border border-[#111111] bg-white !shadow-none h-11',
    formButtonPrimary: "rounded-none bg-[#FF3B00] text-white !shadow-none h-12 uppercase tracking-[0.06em] text-[12px] font-['JetBrains_Mono',monospace]",
    formFieldInput: 'rounded-none border border-[#D8D6D0] bg-white text-[#111111] h-11 !shadow-none',
    footerAction: 'justify-start',
    dividerLine: 'bg-[#D8D6D0]',
    alert: 'rounded-none border-l-4 border-[#D9232E] bg-[#FBEEEE]',
    otpCodeFieldInput: "rounded-none border border-[#111111] font-['JetBrains_Mono',monospace]",
    formFieldRow: 'gap-3',
    main: 'gap-6',
  },
};

function ClerkQueryClientCacheInvalidator() {
  const { addListener } = useClerk();
  const qc = useQueryClient();
  const prevUserIdRef = useRef<string | null | undefined>(undefined);

  useEffect(() => {
    const unsubscribe = addListener(({ user }) => {
      const userId = user?.id ?? null;
      if (prevUserIdRef.current !== undefined && prevUserIdRef.current !== userId) {
        qc.clear();
      }
      prevUserIdRef.current = userId;
    });
    return unsubscribe;
  }, [addListener, qc]);

  return null;
}

function HomeRedirect() {
  return (
    <>
      <Show when="signed-in">
        <Redirect to="/workspace" />
      </Show>
      <Show when="signed-out">
        <Landing />
      </Show>
    </>
  );
}

type Page = 'overview' | 'invites' | 'members' | 'profile' | 'discover' | 'my-events' | 'review' | 'new-event' | 'edit-event' | 'event' | 'saved-events' | 'my-registrations' | 'participants' | 'teams' | 'external-events' | 'team' | 'travel' | 'trip' | 'community' | 'groups' | 'opportunities' | 'venues';

function WorkspaceRoute({ page, adminOnly = false, id }: { page: Page; adminOnly?: boolean; id?: string }) {
  const eid = Number(id);
  return (
    <RequireMember>
      {(member, institution) => (
        <WorkspaceShell member={member} institution={institution}>
          {adminOnly && !canManage(member.role) ? (
            <Restricted />
          ) : page === 'overview' ? (
            <Overview me={member} />
          ) : page === 'invites' ? (
            <Invites />
          ) : page === 'members' ? (
            <Members me={member} />
          ) : page === 'discover' ? (
            <Discover me={member} />
          ) : page === 'my-events' ? (
            <MyEvents me={member} />
          ) : page === 'saved-events' ? (
            <SavedEvents me={member} />
          ) : page === 'my-registrations' ? (
            <MyRegistrations />
          ) : page === 'participants' ? (
            <Participants key={eid} me={member} id={eid} />
          ) : page === 'teams' ? (
            <Teams me={member} />
          ) : page === 'external-events' ? (
            <ExternalEvents me={member} />
          ) : page === 'team' ? (
            <TeamDetail key={eid} me={member} id={eid} />
          ) : page === 'travel' ? (
            <Travel me={member} />
          ) : page === 'trip' ? (
            <TravelDetail key={eid} me={member} id={eid} />
          ) : page === 'community' ? (
            <Community me={member} />
          ) : page === 'groups' ? (
            <Groups me={member} />
          ) : page === 'venues' ? (
            <Venues me={member} />
          ) : page === 'opportunities' ? (
            <Opportunities />
          ) : page === 'review' ? (
            <Review />
          ) : page === 'new-event' ? (
            <NewEvent me={member} />
          ) : page === 'edit-event' ? (
            <EditEvent key={eid} me={member} id={eid} />
          ) : page === 'event' ? (
            <EventDetail key={eid} me={member} id={eid} />
          ) : (
            <Profile me={member} institution={institution} />
          )}
        </WorkspaceShell>
      )}
    </RequireMember>
  );
}

function NotFoundPage() {
  return (
    <div className="min-h-[100dvh] bg-[#f6f5f0] grid-guides flex items-center">
      <div className="relative z-10 px-5 md:px-16">
        <div className="mono text-[11px] tracking-[0.1em] text-[#ff3b00]">ERR / 404</div>
        <h1 className="text-[64px] md:text-[140px] font-extrabold tracking-[-0.06em] leading-[0.85] mt-4">No such<br />platform.</h1>
        <p className="text-[17px] text-[#3a3a37] mt-6 max-w-[40ch]">This route is not on the timetable. Return to the index and pick a listed destination.</p>
        <Link href="/" className="btn btn-ink mt-8" data-testid="link-404-home">Back to index</Link>
      </div>
    </div>
  );
}

function RoutedErrorBoundary({ children }: { children: ReactNode }) {
  const [location] = useLocation();
  return <ErrorBoundary resetKey={location}>{children}</ErrorBoundary>;
}

function ClerkProviderWithRoutes() {
  const [, setLocation] = useLocation();

  return (
    <ClerkProvider
      publishableKey={clerkPubKey}
      proxyUrl={clerkProxyUrl}
      appearance={clerkAppearance}
      signInUrl={`${basePath}/sign-in`}
      signUpUrl={`${basePath}/sign-up`}
      localization={{
        signIn: { start: { title: 'Sign in to Beacon', subtitle: 'Return to your verified campus workspace' } },
        signUp: { start: { title: 'Create your account', subtitle: 'Then enter your join code or provision a campus' } },
      }}
      routerPush={(to) => setLocation(stripBase(to))}
      routerReplace={(to) => setLocation(stripBase(to), { replace: true })}
    >
      <QueryClientProvider client={queryClient}>
        <ClerkQueryClientCacheInvalidator />
        <TooltipProvider>
          <RoutedErrorBoundary>
            <Switch>
              <Route path="/" component={HomeRedirect} />
              <Route path="/sign-in/*?" component={SignInPage} />
              <Route path="/sign-up/*?" component={SignUpPage} />
              <Route path="/onboarding" component={Onboarding} />
              <Route path="/workspace">{() => <WorkspaceRoute page="overview" />}</Route>
              <Route path="/workspace/invites">{() => <WorkspaceRoute page="invites" adminOnly />}</Route>
              <Route path="/workspace/members">{() => <WorkspaceRoute page="members" adminOnly />}</Route>
              <Route path="/workspace/profile">{() => <WorkspaceRoute page="profile" />}</Route>
              <Route path="/workspace/discover">{() => <WorkspaceRoute page="discover" />}</Route>
              <Route path="/workspace/saved-events">{() => <WorkspaceRoute page="saved-events" />}</Route>
              <Route path="/workspace/my-events">{() => <WorkspaceRoute page="my-events" />}</Route>
              <Route path="/workspace/review">{() => <WorkspaceRoute page="review" adminOnly />}</Route>
              <Route path="/workspace/events/new">{() => <WorkspaceRoute page="new-event" />}</Route>
              <Route path="/workspace/teams">{() => <WorkspaceRoute page="teams" />}</Route>
              <Route path="/workspace/external-events">{() => <WorkspaceRoute page="external-events" />}</Route>
              <Route path="/workspace/teams/:id">{(p) => <WorkspaceRoute page="team" id={p.id} />}</Route>
              <Route path="/workspace/travel">{() => <WorkspaceRoute page="travel" />}</Route>
              <Route path="/workspace/travel/:id">{(p) => <WorkspaceRoute page="trip" id={p.id} />}</Route>
              <Route path="/workspace/community">{() => <WorkspaceRoute page="community" />}</Route>
              <Route path="/workspace/opportunities">{() => <WorkspaceRoute page="opportunities" />}</Route>
              <Route path="/workspace/venues">{() => <WorkspaceRoute page="venues" adminOnly />}</Route>
              <Route path="/workspace/groups">{() => <WorkspaceRoute page="groups" />}</Route>
              <Route path="/workspace/my-registrations">{() => <WorkspaceRoute page="my-registrations" />}</Route>
              <Route path="/workspace/events/:id/participants">{(p) => <WorkspaceRoute page="participants" id={p.id} />}</Route>
              <Route path="/workspace/events/:id/edit">{(p) => <WorkspaceRoute page="edit-event" id={p.id} />}</Route>
              <Route path="/workspace/events/:id">{(p) => <WorkspaceRoute page="event" id={p.id} />}</Route>
              <Route component={NotFoundPage} />
            </Switch>
          </RoutedErrorBoundary>
          <Toaster />
        </TooltipProvider>
      </QueryClientProvider>
    </ClerkProvider>
  );
}

function App() {
  return (
    <WouterRouter base={basePath}>
      <ClerkProviderWithRoutes />
    </WouterRouter>
  );
}

export default App;
