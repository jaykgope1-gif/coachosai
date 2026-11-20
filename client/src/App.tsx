import { Toaster } from "@/components/ui/sonner";
import { useCoach } from "@/hooks/useCoach";
import { ClientPageSkeleton, FullPageSkeleton, PageSkeleton } from "@/components/Skeletons";
import { lazyPage } from "@/lib/lazyPage";
import { Suspense } from "react";

// Pages load on demand: a client opening a check-in link downloads the form,
// not the coach's dashboard, charts and admin screens.
const AppShell = lazyPage(() => import("./components/AppShell").then(module => ({ default: module.AppShell })));
const Account = lazyPage(() => import("@/pages/Account"));
const AdminActivity = lazyPage(() => import("@/pages/AdminActivity"));
const AdminActivityLog = lazyPage(() => import("@/pages/AdminActivityLog"));
const AdminAccessRequests = lazyPage(() => import("@/pages/AdminAccessRequests"));
const AdminAiUsage = lazyPage(() => import("@/pages/AdminAiUsage"));
const AdminCoaches = lazyPage(() => import("@/pages/AdminCoaches"));
const AdminFeedback = lazyPage(() => import("@/pages/AdminFeedback"));
const AdminInvites = lazyPage(() => import("@/pages/AdminInvites"));
const CheckIns = lazyPage(() => import("@/pages/CheckIns"));
const ClientCheckIn = lazyPage(() => import("@/pages/ClientCheckIn"));
const ClientLog = lazyPage(() => import("@/pages/ClientLog"));
const ClientProfile = lazyPage(() => import("@/pages/ClientProfile"));
const Dashboard = lazyPage(() => import("@/pages/Dashboard"));
const Landing = lazyPage(() => import("@/pages/Landing"));
const Login = lazyPage(() => import("@/pages/Login"));
const NotFound = lazyPage(() => import("@/pages/NotFound"));
const ProgramBuilder = lazyPage(() => import("@/pages/ProgramBuilder"));
const ProgramShare = lazyPage(() => import("@/pages/ProgramShare"));
const PrivacyPage = lazyPage(() => import("@/pages/Legal").then(module => ({ default: module.PrivacyPage })));
const SupportPage = lazyPage(() => import("@/pages/Legal").then(module => ({ default: module.SupportPage })));
const TermsPage = lazyPage(() => import("@/pages/Legal").then(module => ({ default: module.TermsPage })));
import { useEffect } from "react";
import { Route, Switch, useLocation } from "wouter";
import ErrorBoundary from "./components/ErrorBoundary";
import { ThemeProvider } from "./contexts/ThemeContext";

/** Shown when the session can't be checked (server or database unreachable): not a reason to log out. */
function ConnectionProblem({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-5">
      <div className="card-surface p-6 text-center">
        <h1 className="text-lg font-semibold">Can't connect right now</h1>
        <p className="mt-2 text-sm text-soft">{message}</p>
        <button
          type="button"
          onClick={onRetry}
          className="mt-5 rounded-xl bg-lime px-4 py-2.5 text-sm font-semibold text-lime-foreground"
        >
          Try again
        </button>
      </div>
    </div>
  );
}

/** Everything behind the login sits inside the shared app shell. */
function Protected({ children }: { children: React.ReactNode }) {
  const { coach, loading, error, refresh } = useCoach();
  const [, navigate] = useLocation();

  useEffect(() => {
    if (!loading && !coach && !error) navigate("/login");
  }, [coach, loading, error, navigate]);

  if (!loading && !coach && error) {
    return <ConnectionProblem message={error.message} onRetry={() => void refresh()} />;
  }
  if (loading) return <FullPageSkeleton />;
  if (!coach) return null;
  return (
    <Suspense fallback={<FullPageSkeleton />}>
      <AppShell>
        <Suspense fallback={<PageSkeleton />}>{children}</Suspense>
      </AppShell>
    </Suspense>
  );
}

/** "/": coaches go to their dashboard; everyone else sees the public landing page. */
function Root() {
  const { coach, loading } = useCoach();
  const [, navigate] = useLocation();

  useEffect(() => {
    if (!loading && coach) navigate("/dashboard", { replace: true });
  }, [coach, loading, navigate]);

  if (loading || coach) return <FullPageSkeleton />;
  // Also shown if the server can't be reached: visitors from Instagram still see what CoachOS is.
  return (
    <Suspense fallback={<FullPageSkeleton />}>
      <Landing />
    </Suspense>
  );
}

function Router() {
  return (
    <Switch>
      <Route path="/" component={Root} />
      <Route path="/login" component={Login} />
      <Route path="/dashboard">
        <Protected>
          <Dashboard />
        </Protected>
      </Route>
      <Route path="/clients/:id">
        {params => (
          <Protected>
            <ClientProfile clientId={Number(params.id)} />
          </Protected>
        )}
      </Route>
      <Route path="/program-builder">
        <Protected>
          <ProgramBuilder />
        </Protected>
      </Route>
      <Route path="/program-builder/:clientId">
        {params => (
          <Protected>
            <ProgramBuilder clientId={Number(params.clientId)} />
          </Protected>
        )}
      </Route>
      <Route path="/check-ins">
        <Protected>
          <CheckIns />
        </Protected>
      </Route>
      <Route path="/account">
        <Protected>
          <Account />
        </Protected>
      </Route>
      <Route path="/admin/activity">
        <Protected>
          <AdminActivity />
        </Protected>
      </Route>
      <Route path="/admin/log">
        <Protected>
          <AdminActivityLog />
        </Protected>
      </Route>
      <Route path="/admin/requests">
        <Protected>
          <AdminAccessRequests />
        </Protected>
      </Route>
      <Route path="/admin/ai-usage">
        <Protected>
          <AdminAiUsage />
        </Protected>
      </Route>
      <Route path="/admin/coaches">
        <Protected>
          <AdminCoaches />
        </Protected>
      </Route>
      <Route path="/admin/invites">
        <Protected>
          <AdminInvites />
        </Protected>
      </Route>
      <Route path="/admin/feedback">
        <Protected>
          <AdminFeedback />
        </Protected>
      </Route>
      {/* Public: the shareable client-facing check-in form. */}
      <Route path="/check-in/:token">
        {params => <ClientCheckIn token={params.token} />}
      </Route>
      {/* Public: the client's own training log, same private token as the check-in. */}
      <Route path="/log/:token">
        {params => <ClientLog token={params.token} />}
      </Route>
      <Route path="/program/:token">
        {params => <ProgramShare token={params.token} />}
      </Route>
      {/* Public: terms, privacy and support. */}
      <Route path="/terms" component={TermsPage} />
      <Route path="/privacy" component={PrivacyPage} />
      <Route path="/support" component={SupportPage} />
      <Route component={NotFound} />
    </Switch>
  );
}

function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider defaultTheme="dark">
        <Toaster position="top-center" />
        <Suspense fallback={<ClientPageSkeleton />}>
          <Router />
        </Suspense>
      </ThemeProvider>
    </ErrorBoundary>
  );
}

export default App;
