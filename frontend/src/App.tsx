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
    <header className="h-14 bg-glass backdrop-blur-md border-b border-border/60 flex items-center px-6 shrink-0 select-none justify-between shadow-glow sticky top-0 z-50">
      <div className="flex items-center space-x-4">
        {/* Logo with Outfit font and subtle gradient */}
        <Link to="/" className="flex items-center space-x-2.5 group">
          <div className="w-6.5 h-6.5 rounded bg-primary/10 border border-primary/20 flex items-center justify-center transition-all duration-300 group-hover:border-primary/40 group-hover:shadow-[0_0_10px_rgba(99,102,241,0.2)]">
            <span className="w-2 h-2 rounded-full bg-primary animate-pulse" />
          </div>
          <span className="font-display font-bold text-sm tracking-tight bg-clip-text text-transparent bg-gradient-to-r from-foreground via-foreground to-primary/80">
            AgentXray
          </span>
        </Link>

        {/* Premium tag */}
        <span className="text-[8px] tracking-widest font-semibold font-mono uppercase bg-gradient-to-r from-amber-500/10 to-yellow-500/10 text-amber-400 border border-amber-500/20 px-2 py-0.5 rounded-full select-none">
          PREMIUM
        </span>

        <div className="h-4 w-px bg-border" />

        {/* System metadata */}
        <div className="flex items-center space-x-2 text-[9px] text-muted font-mono uppercase tracking-wider">
          <span>Dashboard</span>
          <span className="px-1.5 py-0.5 bg-card/60 border border-border/80 rounded-sm text-[8px] text-muted/75">v1.0.0</span>
          {systemInfo && (
            <span className="px-1.5 py-0.5 bg-primary-muted rounded-sm text-[8px] text-primary border border-primary/10 flex items-center gap-1 font-medium font-tnum">
              Storage: <span className="font-semibold text-primary uppercase">{systemInfo.storage_backend === "postgres" ? "PostgreSQL" : "SQLite"}</span>
            </span>
          )}
        </div>
      </div>

      <div className="flex items-center space-x-6 text-[10px] font-mono tracking-wider">
        <Link to="/" className="text-muted hover:text-foreground transition-colors duration-150 uppercase">
          Sessions
        </Link>
        <Link to="/pricing" className="text-muted hover:text-foreground transition-colors duration-150 uppercase">
          Pricing
        </Link>
        
        {/* Status Dot */}
        <div className="flex items-center space-x-1.5 pl-2 border-l border-border">
          <span className="w-1.5 h-1.5 rounded-full bg-success animate-pulse" />
          <span className="text-[9px] text-muted font-mono uppercase">Connected</span>
        </div>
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

