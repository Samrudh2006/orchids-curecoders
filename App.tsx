import React, { useState, useEffect } from "react";
import NotFound from './components/NotFound';
import {
  BrowserRouter as Router,
  Routes,
  Route,
  useNavigate,
} from "react-router-dom";
import { ThemeProvider, useTheme } from "./context/ThemeContext";
import { VoiceAssistantProvider } from "./context/VoiceAssistantContext";
import { QueryLimitProvider } from "./context/QueryLimitContext";
import ARIAEnhancedWrapper from "./components/ARIAEnhancedWrapper";
import Header from "./components/Header";
import Footer from "./components/Footer";
import SeoManager from "./components/SeoManager";
import Home from "./pages/Home";

// Everything except the landing page is split out, so a first visit only
// downloads the route the visitor asked for.
const History = React.lazy(() => import("./pages/History"));
const Architecture = React.lazy(() => import("./pages/Architecture"));
const SampleOutputs = React.lazy(() => import("./pages/SampleOutputs"));
const MockAPIs = React.lazy(() => import("./pages/MockAPIs"));
const StrategicQueries = React.lazy(() => import("./pages/StrategicQueries"));
const ProductJourney = React.lazy(() => import("./pages/ProductJourney"));
const ReportsDemo = React.lazy(() => import("./pages/ReportsDemo"));
const Payment = React.lazy(() => import("./pages/Payment"));
const Privacy = React.lazy(() => import("./pages/Privacy"));
const Terms = React.lazy(() => import("./pages/Terms"));
const SearchModal = React.lazy(() => import("./components/SearchModal"));
const ComparisonTool = React.lazy(() => import("./components/ComparisonTool"));
const CollaborationPanel = React.lazy(() => import("./components/CollaborationPanel"));
const BookmarksManager = React.lazy(() => import("./components/BookmarksManager"));
const KeyboardShortcutsModal = React.lazy(() => import("./components/KeyboardShortcutsModal"));
const VoiceChatWidget = React.lazy(() => import("./components/VoiceChatWidget"));
const VoiceEnableRow = React.lazy(() => import("./components/VoiceEnableRow"));
const LoginModal = React.lazy(() => import("./components/LoginModal"));
const MirrorBanner = React.lazy(() => import("./components/MirrorBanner"));

function RouteFallback() {
  return (
    <div role="status" aria-live="polite" className="flex min-h-[calc(100dvh-4rem)] items-center justify-center">
      <span className="sr-only">Loading page</span>
      <span className="h-8 w-8 animate-spin rounded-full border-2 border-slate-300 border-t-primary" aria-hidden="true" />
    </div>
  );
}
import { useKeyboardShortcuts } from "./hooks/useKeyboardShortcuts";
import { useAppContext } from "./hooks/useAppContext";
import LockedFeatureGate from "./components/LockedFeatureGate";

function AppContent() {
  const navigate = useNavigate();
  const { toggleTheme } = useTheme();
  const { login } = useAppContext();
  const [showSearch, setShowSearch] = useState(false);
  const [showComparison, setShowComparison] = useState(false);
  const [showCollaboration, setShowCollaboration] = useState(false);
  const [showBookmarks, setShowBookmarks] = useState(false);
  const [showShortcuts, setShowShortcuts] = useState(false);
  const [showLogin, setShowLogin] = useState(false);

  const closeAllModals = () => {
    setShowSearch(false);
    setShowComparison(false);
    setShowCollaboration(false);
    setShowBookmarks(false);
    setShowShortcuts(false);
    setShowLogin(false);
  };

  useEffect(() => {
    const handleOpenLogin = () => {
      closeAllModals();
      setShowLogin(true);
    };
    window.addEventListener("open-login", handleOpenLogin);
    return () => {
      window.removeEventListener("open-login", handleOpenLogin);
    };
  }, []);

  useKeyboardShortcuts({
    "ctrl+k": () => {
      closeAllModals();
      setShowSearch(true);
    },
    "ctrl+b": () => {
      closeAllModals();
      setShowBookmarks(true);
    },
    "ctrl+shift+c": () => {
      closeAllModals();
      setShowComparison(true);
    },
    "ctrl+shift+t": toggleTheme,
    escape: closeAllModals,
    "shift+?": () => {
      closeAllModals();
      setShowShortcuts(true);
    },
  });

  const handleSearch = (query: string) => {
    const saved = JSON.parse(
      localStorage.getItem("curecoders_recent_searches") || "[]",
    );
    const updated = [query, ...saved.filter((s: string) => s !== query)].slice(
      0,
      10,
    );
    localStorage.setItem("curecoders_recent_searches", JSON.stringify(updated));
    navigate("/");
    window.dispatchEvent(new CustomEvent("run-query", { detail: query }));
  };

  return (
    <div className="bg-slate-50 dark:bg-slate-900 min-h-screen text-slate-800 dark:text-slate-200 font-sans transition-colors duration-300">
      {/* The GitHub Pages mirror is a static copy, so it says so before
          anything else. The mirror is the only build served from a sub-path,
          so the build's own base decides this and the real site never loads
          the chunk. */}
      {import.meta.env.BASE_URL !== "/" && (
        <React.Suspense fallback={null}>
          <MirrorBanner />
        </React.Suspense>
      )}
      {/* First focusable element on every page, so one Tab reaches it. */}
      <nav aria-label="Skip links">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-[80] focus:rounded-lg focus:bg-white focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-slate-900 focus:shadow-lg dark:focus:bg-slate-800 dark:focus:text-white"
      >
        Skip to content
      </a>
      </nav>
      <Header
        onOpenSearch={() => setShowSearch(true)}
        onOpenBookmarks={() => setShowBookmarks(true)}
        onOpenComparison={() => setShowComparison(true)}
        onOpenCollaboration={() => setShowCollaboration(true)}
        onOpenLogin={() => setShowLogin(true)}
      />
      {/* Phone-only, in the flow: the wide "Enable voice" pill cannot float
          over a full-width card without covering it. */}
      <React.Suspense fallback={null}>
        <VoiceEnableRow />
      </React.Suspense>
      <main id="main-content" tabIndex={-1}>
        <SeoManager />
        <React.Suspense fallback={<RouteFallback />}>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route
            path="/history"
            element={
              <LockedFeatureGate featureName="Research History" isFullPage>
                <History />
              </LockedFeatureGate>
            }
          />
          <Route
            path="/architecture"
            element={
              <Architecture />
            }
          />
          <Route
            path="/samples"
            element={
              <SampleOutputs />
            }
          />
          <Route
            path="/apis"
            element={
              <MockAPIs />
            }
          />
          <Route
            path="/queries"
            element={
              <StrategicQueries />
            }
          />
          <Route
            path="/journey"
            element={
              <ProductJourney />
            }
          />
          <Route
            path="/reports"
            element={
              <ReportsDemo />
            }
          />
          <Route path="/payment" element={<Payment />} />
          <Route path="/privacy" element={<Privacy />} />
          <Route path="/terms" element={<Terms />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
        </React.Suspense>
      </main>
      <Footer />

      {/* Each dialog is mounted when it opens. Rendering them closed made the
          browser fetch and parse every one of these chunks on first paint. */}
      {showSearch && (
        <SearchModal
          isOpen
          onClose={() => setShowSearch(false)}
          onSearch={handleSearch}
        />
      )}
      {showComparison && (
        <ComparisonTool
          isOpen
          onClose={() => setShowComparison(false)}
        />
      )}
      {showCollaboration && (
        <CollaborationPanel
          isOpen
          onClose={() => setShowCollaboration(false)}
        />
      )}
      {showBookmarks && (
        <BookmarksManager
          isOpen
          onClose={() => setShowBookmarks(false)}
        />
      )}
      {showShortcuts && (
        <KeyboardShortcutsModal
          isOpen
          onClose={() => setShowShortcuts(false)}
        />
      )}
      {showLogin && (
        <LoginModal
          isOpen
          onClose={() => setShowLogin(false)}
          onLoginSuccess={login}
        />
      )}
      <VoiceChatWidget />
    </div>
  );
}

function App() {
  return (
    <ARIAEnhancedWrapper>
      <Router basename={import.meta.env.BASE_URL}>
        <AppContent />
      </Router>
    </ARIAEnhancedWrapper>
  );
}

export default App;
