import { BrowserRouter, Routes, Route, Link } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import SessionListPage from "./pages/SessionListPage";
import SessionDetailPage from "./pages/SessionDetailPage";
import ComparePage from "./pages/ComparePage";
import PricingPage from "./pages/PricingPage";
import { useSystemInfo } from "./api/hooks";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,
      retry: 1,
    },
  },
});

export function AppHeader() {
  const { data: systemInfo } = useSystemInfo();

  return (
    <header className="h-10 bg-card border-b border-border flex items-center px-4 shrink-0 select-none justify-between">
      <div className="flex items-center">
        <div className="flex items-center space-x-2">
          <span className="w-2.5 h-2.5 rounded-full bg-primary animate-pulse" />
          <span className="font-mono text-sm font-semibold tracking-wider text-primary">AGENT_XRAY</span>
        </div>
        <div className="ml-4 border-l border-border pl-4 flex items-center space-x-2 text-xs text-muted">
          <span>Local Observability Dashboard</span>
          <span className="px-1 py-0.5 bg-accent rounded text-[10px] text-muted font-mono">v1.0.0</span>
          {systemInfo && (
            <span className="px-1.5 py-0.5 bg-accent rounded text-[10px] text-muted font-mono border border-border/40 flex items-center gap-1">
              Storage: <span className="text-primary font-semibold">{systemInfo.storage_backend === "postgres" ? "PostgreSQL" : "SQLite"}</span>
            </span>
          )}
        </div>
      </div>
      <div className="flex items-center space-x-4 text-xs font-mono pr-2">
        <Link to="/" className="text-muted hover:text-foreground transition-colors">Sessions</Link>
        <Link to="/pricing" className="text-muted hover:text-foreground transition-colors">Pricing Reference</Link>
      </div>
    </header>
  );
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <div className="min-h-screen bg-background text-foreground font-sans flex flex-col">
          <AppHeader />
          
          <main className="flex-1 overflow-auto">
            <Routes>
              <Route path="/" element={<SessionListPage />} />
              <Route path="/sessions/:sessionId" element={<SessionDetailPage />} />
              <Route path="/compare" element={<ComparePage />} />
              <Route path="/pricing" element={<PricingPage />} />
            </Routes>
          </main>
        </div>
      </BrowserRouter>
    </QueryClientProvider>
  );
}

export default App;

