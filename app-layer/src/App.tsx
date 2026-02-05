import { Routes, Route } from 'react-router-dom';
import { Library, BookReader, LoginPage, SignupPage, VerificationPage, ForgotPasswordPage } from './pages';
import { TooltipProvider } from "@/components/ui/tooltip";
import { ProtectedRoute, AuthCallback, AuthErrorBoundary } from '@/components/auth';
import './App.css';

import { useEffect } from 'react';
import { useAuthStore } from '@/stores/kratosAuthStore';
import { UnifiedSyncProvider } from '@/contexts/UnifiedSyncContext';

// BroadcastChannel for cross-tab logout synchronization
const authChannel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('gnoril_auth') : null;

function App() {
  const { checkAuth } = useAuthStore();

  useEffect(() => {
    // Initialize auth state on app load
    checkAuth();

    // Listen for cross-tab logout events
    authChannel?.addEventListener('message', (event) => {
      if (event.data?.type === 'logout') {
        console.log('[App] Received logout event from another tab');
        // Clear local auth state and redirect to login
        useAuthStore.setState({ user: null, isLoading: false, isInitialized: true });
        window.location.replace('/login');
      }
    });

    // Clear dark mode initially (handled by pages)
    document.documentElement.classList.remove('dark');

    // FIX: Remove [checkAuth] dependency to prevent infinite loops
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <TooltipProvider>
      <div className="app-container">
        <AuthErrorBoundary>
          <UnifiedSyncProvider>
            <Routes>
            {/* Login Route - Redirects to dashboard if already authenticated */}
            <Route path="/login" element={
                <ProtectedRoute redirectIfAuthenticated redirectTo="/">
                    <LoginPage />
                </ProtectedRoute>
            } />

            {/* Signup Route - Direct Auth */}
            <Route path="/signup" element={<SignupPage />} />

            {/* Verification Route - Public but requires code */}
            <Route path="/verification" element={<VerificationPage />} />

            {/* Forgot Password Route - Direct Auth */}
            <Route path="/forgot-password" element={<ForgotPasswordPage />} />

            {/* Auth Callback Route */}
            <Route path="/auth/token" element={<AuthCallback />} />

            {/* Dashboard - redirects here after login */}
            <Route
              path="/dashboard"
              element={
                <ProtectedRoute>
                  <Library />
                </ProtectedRoute>
              }
            />

            {/* Home / Library - Protected */}
            <Route
              path="/"
              element={
                <ProtectedRoute>
                  <Library />
                </ProtectedRoute>
              }
            />

            {/* Library Sub-routes */}
            <Route
              path="/notes"
              element={
                <ProtectedRoute>
                  <Library />
                </ProtectedRoute>
              }
            />
            <Route
              path="/highlights"
              element={
                <ProtectedRoute>
                  <Library />
                </ProtectedRoute>
              }
            />
            <Route
              path="/processing"
              element={
                <ProtectedRoute>
                  <Library />
                </ProtectedRoute>
              }
            />

            {/* Book Reader - Protected, handles all /book/:bookId/* routes */}
            <Route
              path="/book/:bookId/*"
              element={
                <ProtectedRoute>
                  <BookReader />
                </ProtectedRoute>
              }
            />

            {/* Fallback to library (protected) */}
            <Route
              path="*"
              element={
                <ProtectedRoute>
                  <Library />
                </ProtectedRoute>
              }
            />
            </Routes>
          </UnifiedSyncProvider>
        </AuthErrorBoundary>
      </div>
    </TooltipProvider>
  );
}

export default App;
