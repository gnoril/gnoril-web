import { Routes, Route } from 'react-router-dom';
import { Library, BookReader } from './pages';
import { TooltipProvider } from "@/components/ui/tooltip";
import { ProtectedRoute, AuthCallback } from '@/components/auth';
import './App.css';

import { useEffect } from 'react';
import { useAuthStore } from '@/stores/authStore';
import { UnifiedSyncProvider } from '@/contexts/UnifiedSyncContext';

function App() {
  const checkAuth = useAuthStore(state => state.checkAuth);
  const loginUrl = useAuthStore(state => state.loginUrl);

  useEffect(() => {
    // 1. Check for logout intent (from "Logout" flow)
    const logoutIntent = sessionStorage.getItem('gnoril_logout_intent');

    if (logoutIntent === 'force_login') {
      // Clear the intent
      sessionStorage.removeItem('gnoril_logout_intent');

      // Navigate to the API login endpoint with forced prompt
      // Use full URL to api-gateway, not relative path
      window.location.href = `${loginUrl}?prompt=login`;
      return;
    }

    // 2. Initialize auth state on app load
    checkAuth();

    // Clear dark mode initially (handled by pages)
    document.documentElement.classList.remove('dark');

    // FIX: Remove [checkAuth] dependency to prevent infinite loops
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <TooltipProvider>
      <div className="app-container">
        <UnifiedSyncProvider>
          <Routes>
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
      </div>
    </TooltipProvider>
  );
}

export default App;
