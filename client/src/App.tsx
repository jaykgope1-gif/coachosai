import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useCoach } from "@/hooks/useCoach";
import Account from "@/pages/Account";
import AdminAiUsage from "@/pages/AdminAiUsage";
import AdminCoaches from "@/pages/AdminCoaches";
import AdminFeedback from "@/pages/AdminFeedback";
import AdminInvites from "@/pages/AdminInvites";
import CheckIns from "@/pages/CheckIns";
import ClientCheckIn from "@/pages/ClientCheckIn";
import ClientLog from "@/pages/ClientLog";
import ClientProfile from "@/pages/ClientProfile";
import Dashboard from "@/pages/Dashboard";
import { PrivacyPage, SupportPage, TermsPage } from "@/pages/Legal";
import Login from "@/pages/Login";
import NotFound from "@/pages/NotFound";
import ProgramBuilder from "@/pages/ProgramBuilder";
import ProgramShare from "@/pages/ProgramShare";
import { useEffect } from "react";
import { Route, Switch, useLocation } from "wouter";
import { AppShell } from "./components/AppShell";
import ErrorBoundary from "./components/ErrorBoundary";
import { ThemeProvider } from "./contexts/ThemeContext";

/** Everything behind the login sits inside the shared app shell. */
function Protected({ children }: { children: React.ReactNode }) {
  const { coach, loading } = useCoach();
  const [, navigate] = useLocation();

  useEffect(() => {
    if (!loading && !coach) navigate("/login");
  }, [coach, loading, navigate]);

  if (loading) {
    return (
      <div className="flex min-h-dvh items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-white/15 border-t-lime" />
      </div>
    );
  }
  if (!coach) return null;
  return <AppShell>{children}</AppShell>;
}

function Root() {
  const { coach, loading } = useCoach();
  const [, navigate] = useLocation();

  useEffect(() => {
    if (loading) return;
    navigate(coach ? "/dashboard" : "/login", { replace: true });
  }, [coach, loading, navigate]);

  return (
    <div className="flex min-h-dvh items-center justify-center">
      <div className="h-8 w-8 animate-spin rounded-full border-2 border-white/15 border-t-lime" />
    </div>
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
        <TooltipProvider>
          <Toaster position="top-center" />
          <Router />
        </TooltipProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}

export default App;
