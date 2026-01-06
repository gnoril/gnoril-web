import { create } from 'zustand';

// Helper to get env vars from window.ENV (runtime) or import.meta.env (build time/dev)
const getEnv = (key: string) => {
    if (typeof window !== 'undefined' && (window as any).ENV && (window as any).ENV[key]) {
        return (window as any).ENV[key];
    }
    return import.meta.env[key] || '';
};

const rawBaseUrl = getEnv('VITE_API_BASE_URL');
const API_BASE_URL = rawBaseUrl.endsWith('/') ? rawBaseUrl.slice(0, -1) : rawBaseUrl;

interface User {
    id: string;
    username: string;
    email?: string;
    name?: string;
    picture?: string;
}

interface AuthStore {
    user: User | null;
    isLoading: boolean;
    isInitialized: boolean;
    error: string | null;

    // URLs
    loginUrl: string;
    logoutUrl: string;

    // Actions
    checkAuth: () => Promise<void>;
    logout: () => Promise<void>;
    switchUser: () => Promise<void>;
    refreshToken: () => Promise<boolean>;
    clearError: () => void;
}

export const useAuthStore = create<AuthStore>((set, get) => ({
    user: null,
    isLoading: true,
    isInitialized: false,
    error: null,

    loginUrl: `${API_BASE_URL}/auth/login`,
    logoutUrl: `${API_BASE_URL}/auth/logout`,

    checkAuth: async () => {
        // If we are already authenticated and initialized, don't check again
        if (get().user && get().isInitialized) {
            return;
        }

        set({ isLoading: true, error: null });
        try {
            const response = await fetch(`${API_BASE_URL}/users/me`, {
                method: 'GET',
                credentials: 'include',
            });

            const contentType = response.headers.get("content-type");

            if (response.ok && contentType && contentType.includes("application/json")) {
                const user = await response.json();
                console.log("Logged in user:", user);
                set({ user, isLoading: false, isInitialized: true });
            } else if (response.status === 401) {
                // Try to refresh the token
                const refreshed = await get().refreshToken();
                if (refreshed) {
                    // Retry the auth check after refresh
                    const retryResponse = await fetch(`${API_BASE_URL}/users/me`, {
                        method: 'GET',
                        credentials: 'include',
                    });
                    if (retryResponse.ok) {
                        const user = await retryResponse.json();
                        set({ user, isLoading: false, isInitialized: true });
                        return;
                    }
                }
                console.log("Not logged in");
                set({ user: null, isLoading: false, isInitialized: true });
            } else {
                console.log("Auth check failed with status:", response.status);
                if (contentType && !contentType.includes("application/json")) {
                    console.error("Expected JSON response but got:", contentType, "- PROXY CONFIGURATION ERROR: Restart dev server.");
                }
                set({ user: null, isLoading: false, isInitialized: true });
            }
        } catch (error) {
            console.error("Auth check failed", error);
            set({
                user: null,
                isLoading: false,
                isInitialized: true,
                error: 'Failed to check authentication status'
            });
        }
    },

    refreshToken: async () => {
        try {
            const response = await fetch(`${API_BASE_URL}/auth/refresh`, {
                method: 'POST',
                credentials: 'include',
            });

            if (response.ok) {
                console.log("Token refreshed successfully");
                return true;
            }
            console.log("Token refresh failed");
            return false;
        } catch (error) {
            console.error("Token refresh error:", error);
            return false;
        }
    },

    logout: async () => {
        const { logoutUrl } = get();
        set({ user: null, isLoading: false });

        // Mark intent to force login on return
        sessionStorage.setItem('gnoril_logout_intent', 'force_login');

        // Redirect browser to logout endpoint (which will redirect to Zitadel then back here)
        window.location.href = logoutUrl;
    },

    switchUser: async () => {
        const { logoutUrl } = get();
        set({ user: null, isLoading: false });
        // Redirect to logout, then to login with prompt=select_account
        // We pass the relative path as redirect parameter
        const loginPath = '/auth/login?prompt=select_account';
        window.location.href = `${logoutUrl}?redirect=${encodeURIComponent(loginPath)}`;
    },

    clearError: () => set({ error: null }),
}));

// ============================================================================
// Global 401 Handler - Intercepts all fetch requests
// ============================================================================

let isRefreshing = false;
let refreshPromise: Promise<boolean> | null = null;

/**
 * Enhanced fetch that handles 401 errors globally with automatic token refresh
 */
export async function fetchWithAuth(
    endpoint: string,
    options: RequestInit = {}
): Promise<Response> {
    const url = `${API_BASE_URL}${endpoint.startsWith('/') ? endpoint : '/' + endpoint}`;

    const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        ...(options.headers as Record<string, string> || {}),
    };

    if (options.body instanceof FormData) {
        delete headers['Content-Type'];
    }

    const defaultOptions: RequestInit = {
        ...options,
        credentials: 'include',
        headers,
    };

    try {
        let response = await fetch(url, defaultOptions);

        // Handle 401 - attempt token refresh
        if (response.status === 401) {
            // Prevent multiple simultaneous refresh attempts
            if (!isRefreshing) {
                isRefreshing = true;
                refreshPromise = useAuthStore.getState().refreshToken();
            }

            const refreshed = await refreshPromise;
            isRefreshing = false;
            refreshPromise = null;

            if (refreshed) {
                // Retry the original request
                response = await fetch(url, defaultOptions);

                // If still 401 after refresh, redirect to login
                if (response.status === 401) {
                    console.log("Session expired, redirecting to login");
                    redirectToLogin();
                }
            } else {
                // Refresh failed, redirect to login
                console.log("Token refresh failed, redirecting to login");
                redirectToLogin();
            }
        }

        return response;
    } catch (error) {
        console.error(`API Call failed: ${url}`, error);
        throw error;
    }
}

/**
 * Redirect to login page
 */
export function redirectToLogin() {
    const { loginUrl } = useAuthStore.getState();
    // Clear local state
    useAuthStore.setState({ user: null, isLoading: false });
    // Redirect to backend login endpoint
    window.location.href = loginUrl;
}

/**
 * Check if user is authenticated
 */
export function isAuthenticated(): boolean {
    return useAuthStore.getState().user !== null;
}
