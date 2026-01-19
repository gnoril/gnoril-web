import React from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuthStore } from '@/stores/authStore';
import { LoadingScreen } from './LoadingScreen';

interface ProtectedRouteProps {
    children: React.ReactNode;
    /** If true, redirects authenticated users away (for login pages) */
    redirectIfAuthenticated?: boolean;
    /** Where to redirect if not authenticated */
    redirectTo?: string;
}

/**
 * ProtectedRoute component that handles authentication checks.
 * - Shows loading screen while checking auth
 * - Redirects to login if not authenticated
 * - Can optionally redirect away from login pages if already authenticated
 */
export function ProtectedRoute({
    children,
    redirectIfAuthenticated = false,
    redirectTo = '/'
}: ProtectedRouteProps) {
    const { user, isLoading, isInitialized, loginUrl } = useAuthStore();
    const location = useLocation();

    // Show loading screen while initializing auth
    if (!isInitialized || isLoading) {
        return <LoadingScreen message="Checking authentication..." />;
    }

    // Handle redirect for authenticated users (e.g., login page)
    if (redirectIfAuthenticated && user) {
        // Redirect to the page they came from, or default
        const from = (location.state as { from?: string })?.from || redirectTo;
        return <Navigate to={from} replace />;
    }

    // Handle redirect for unauthenticated users
    if (!redirectIfAuthenticated && !user) {
        // Automatically redirect to login page
        window.location.href = loginUrl;
        return (
            <LoadingScreen message="Redirecting to login..." />
        );
    }

    return <>{children}</>;
}

/**
 * PublicRoute - Routes that are accessible to everyone
 * No authentication check needed
 */
export function PublicRoute({ children }: { children: React.ReactNode }) {
    return <>{children}</>;
}
