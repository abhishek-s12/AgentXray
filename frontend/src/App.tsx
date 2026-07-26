import { BrowserRouter, Routes, Route, Link } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import SessionListPage from "./pages/SessionListPage";
import SessionDetailPage from "./pages/SessionDetailPage";
import ComparePage from "./pages/ComparePage";
import PricingPage from "./pages/PricingPage";
import { useSystemInfo } from "./api/hooks";

import { motion } from "framer-motion";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,
      retry: 1,
    },
  },
});

function PageTransition({ children }: { children: React.ReactNode }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 4 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -4 }}
      transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
      className="h-full w-full"
    >
      {children}
    </motion.div>
  );
}

export function AppHeader() {
  const { data: systemInfo } = useSystemInfo();

  return (
    <header className="h-12 bg-card border-b border-border flex items-center px-6 shrink-0 select-none justify-between shadow-sm">
      <div className="flex items-center">
        <div className="flex items-center space-x-2">
          <span className="w-2.5 h-2.5 rounded-full bg-primary animate-pulse" />
          <span className="font-mono text-sm font-semibold tracking-wider text-primary">AGENT_XRAY</span>
        </div>
        <div className="ml-4 border-l border-border pl-4 flex items-center space-x-2 text-[10px] text-muted font-mono uppercase tracking-wider">
          <span>Local Observability Dashboard</span>
          <span className="px-1.5 py-0.5 bg-card border border-border rounded-sm text-[9px] text-muted/80">v1.0.0</span>
          {systemInfo && (
            <span className="px-1.5 py-0.5 bg-primary-muted rounded-sm text-[9px] text-primary border border-primary/10 flex items-center gap-1 font-medium font-tnum">
              Storage: <span className="font-semibold text-primary uppercase">{systemInfo.storage_backend === "postgres" ? "PostgreSQL" : "SQLite"}</span>
            </span>
          )}
        </div>
      </div>
      <div className="flex items-center space-x-5 text-[10px] font-mono pr-2 uppercase tracking-wider">
        <Link to="/" className="text-muted hover:text-foreground transition-colors duration-150">Sessions</Link>
        <Link to="/pricing" className="text-muted hover:text-foreground transition-colors duration-150">Pricing Reference</Link>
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
              <Route path="/" element={<PageTransition><SessionListPage /></PageTransition>} />
              <Route path="/sessions/:sessionId" element={<PageTransition><SessionDetailPage /></PageTransition>} />
              <Route path="/compare" element={<PageTransition><ComparePage /></PageTransition>} />
              <Route path="/pricing" element={<PageTransition><PricingPage /></PageTransition>} />
            </Routes>
          </main>
        </div>
      </BrowserRouter>
    </QueryClientProvider>
  );
}

export default App;

