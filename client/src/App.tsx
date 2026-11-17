import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useCoach } from "@/hooks/useCoach";
import { Suspense, lazy, useEffect } from "react";
import { Route, Switch, useLocation } from "wouter";
import { AppShell } from "./components/AppShell";
import ErrorBoundary from "./components/ErrorBoundary";
import { ThemeProvider } from "./contexts/ThemeContext";

// Each page loads only when it's visited, so a client opening their check-in link
// on a phone downloads that page, not the coach's whole app.
const Account = lazy(() => import("@/pages/Account"));
const AdminAiUsage = lazy(() => import("@/pages/AdminAiUsage"));
const AdminCoaches = lazy(() => import("@/pages/AdminCoaches"));
const AdminFeedback = lazy(() => import("@/pages/AdminFeedback"));
const AdminInvites = lazy(() => import("@/pages/AdminInvites"));
const AdminSignups = lazy(() => import("@/pages/AdminSignups"));
const Landing = lazy(() => import("@/pages/Landing"));
const CheckIns = lazy(() => import("@/pages/CheckIns"));
const CheckInFormEditor = lazy(() => import("@/pages/CheckInFormEditor"));
const ClientCheckIn = lazy(() => import("@/pages/ClientCheckIn"));
const ClientLog = lazy(() => import("@/pages/ClientLog"));
const ClientProfile = lazy(() => import("@/pages/ClientProfile"));
const Dashboard = lazy(() => import("@/pages/Dashboard"));
const Login = lazy(() => import("@/pages/Login"));
const NotFound = lazy(() => import("@/pages/NotFound"));
const ProgramBuilder = lazy(() => import("@/pages/ProgramBuilder"));
const ProgramShare = lazy(() => import("@/pages/ProgramShare"));
const ThisWeek = lazy(() => import("@/pages/ThisWeek"));
const ForgotPasswordPage = lazy(() => import("@/pages/PasswordReset").then(module => ({ default: module.ForgotPasswordPage })));
const ResetPasswordPage = lazy(() => import("@/pages/PasswordReset").then(module => ({ default: module.ResetPasswordPage })));
const PrivacyPage = lazy(() => import("@/pages/Legal").then(module => ({ default: module.PrivacyPage })));
const SupportPage = lazy(() => import("@/pages/Legal").then(module => ({ default: module.SupportPage })));
const TermsPage = lazy(() => import("@/pages/Legal").then(module => ({ default: module.TermsPage })));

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
  if (loading) {
    return (
      <div className="flex min-h-dvh items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-white/15 border-t-lime" />
      </div>
    );
  }
  if (!coach) return null;
  // Pages load on demand; keep the shell (nav) on screen while one loads.
  return (
    <AppShell>
      <Suspense fallback={<div className="shimmer h-64 rounded-2xl" role="status" aria-label="Loading" />}>{children}</Suspense>
    </AppShell>
  );
}

function Root() {
  const { coach, loading, error, refresh } = useCoach();
  const [, navigate] = useLocation();

  useEffect(() => {
    // Logged-in coaches go straight to This week; everyone else sees the landing page.
    if (!loading && !error && coach) navigate("/this-week", { replace: true });
  }, [coach, loading, error, navigate]);

  if (!loading && error) {
    return <ConnectionProblem message={error.message} onRetry={() => void refresh()} />;
  }
  if (!loading && !coach) return <Landing />;

  return (
    <div className="flex min-h-dvh items-center justify-center">
      <div className="h-8 w-8 animate-spin rounded-full border-2 border-white/15 border-t-lime" />
    </div>
  );
}

function PageLoading() {
  return (
    <div className="flex min-h-dvh items-center justify-center" role="status" aria-label="Loading">
      <div className="h-8 w-8 animate-spin rounded-full border-2 border-white/15 border-t-lime" />
    </div>
  );
}

function Router() {
  return (
    <Suspense fallback={<PageLoading />}>
    <Switch>
      <Route path="/" component={Root} />
      <Route path="/login" component={Login} />
      <Route path="/forgot-password" component={ForgotPasswordPage} />
      <Route path="/reset-password/:token">{params => <ResetPasswordPage token={params.token} />}</Route>
      <Route path="/this-week">
        <Protected>
          <ThisWeek />
        </Protected>
      </Route>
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
      <Route path="/check-ins/form">
        <Protected>
          <CheckInFormEditor />
        </Protected>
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
      <Route path="/admin/signups">
        <Protected>
          <AdminSignups />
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
    </Suspense>
  );
}

function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider defaultTheme="dark">
        <TooltipProvider>
          <Toaster position="top-center" />
          <Router />
        </TooltipProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}

export default App;
