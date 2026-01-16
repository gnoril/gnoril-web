import { create } from 'zustand';

// Helper to get env vars from window.ENV (runtime) or import.meta.env (build time/dev)
const getEnv = (key: string) => {
    if (typeof window !== 'undefined' && (window as any).ENV && (window as any).ENV[key]) {
        return (window as any).ENV[key];
    }
    return import.meta.env[key] || '';
};

export const API_BASE_URL = getEnv('VITE_API_BASE_URL').replace(/\/$/, '');

interface User {
    id: string;
    username: string;
    email?: string;
    name?: string;
    picture?: string;
    used_tokens?: number;
    allowed_tokens?: number;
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
    // New action to set token from URL callback
    setToken: (accessToken: string, refreshToken?: string, expiresIn?: number, idToken?: string) => void;
}

export const useAuthStore = create<AuthStore>((set, get) => ({
    user: null,
    isLoading: true,
    isInitialized: false,
    error: null,

    loginUrl: `${API_BASE_URL}/auth/login`,
    logoutUrl: `${API_BASE_URL}/auth/logout`,

    setToken: (accessToken: string, refreshToken?: string, expiresIn?: number, idToken?: string) => {
        localStorage.setItem('access_token', accessToken);
        if (refreshToken) localStorage.setItem('refresh_token', refreshToken);
        if (idToken) localStorage.setItem('id_token', idToken);
        if (expiresIn) {
            const expiresAt = Date.now() + (expiresIn * 1000);
            localStorage.setItem('token_expires_at', expiresAt.toString());
        }
        // Force re-check auth
        get().checkAuth();
    },

    checkAuth: async () => {
        // If we have no token, stop immediately
        const token = localStorage.getItem('access_token');
        if (!token) {
            console.log("No token in localStorage");
            set({ user: null, isLoading: false, isInitialized: true });
            return;
        }

        // If we are already authenticated and initialized, don't check again
        if (get().user && get().isInitialized) {
            return;
        }

        set({ isLoading: true, error: null });
        try {
            const response = await fetch(`${API_BASE_URL}/users/me`, {
                method: 'GET',
                headers: {
                    'Authorization': `Bearer ${token}`
                },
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
                    // Get new token
                    const newToken = localStorage.getItem('access_token');
                    const retryResponse = await fetch(`${API_BASE_URL}/users/me`, {
                        method: 'GET',
                        headers: {
                            'Authorization': `Bearer ${newToken}`
                        },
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
        const refreshTokenFromStorage = localStorage.getItem('refresh_token');

        if (refreshTokenFromStorage) {
            try {
                // If we have a refresh token (manual flow support)
                const response = await fetch(`${API_BASE_URL}/auth/refresh`, {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                    },
                    body: JSON.stringify({ refresh_token: refreshTokenFromStorage })
                });

                if (response.ok) {
                    const data = await response.json();
                    if (data.access_token) {
                        get().setToken(data.access_token, data.refresh_token, data.expires_in);
                        console.log("Token refreshed successfully (manual)");
                        return true;
                    }
                }
            } catch (e) {
                console.error("Manual refresh failed", e);
            }
        }

        console.log("Token refresh failed");
        return false;
    },

    logout: async () => {
        const { logoutUrl } = get();
        // DO NOT clear user state yet - it triggers ProtectedRoute which redirects to loginUrl
        // set({ user: null, isLoading: false });

        // Get ID token for hint before clearing
        const idToken = localStorage.getItem('id_token');

        // Clear tokens from storage (browser will keep memory state until redirect)
        localStorage.removeItem('access_token');
        localStorage.removeItem('refresh_token');
        localStorage.removeItem('token_expires_at');
        localStorage.removeItem('id_token');

        // Mark intent to force login on return
        sessionStorage.setItem('gnoril_logout_intent', 'force_login');

        // Construct logout URL with hint
        let finalLogoutUrl = logoutUrl;
        if (idToken) {
            // Check if logoutUrl already has query params
            const separator = finalLogoutUrl.includes('?') ? '&' : '?';
            finalLogoutUrl += `${separator}id_token_hint=${encodeURIComponent(idToken)}`;
        }

        // Redirect browser to logout endpoint (which will redirect to Zitadel then back here)
        window.location.href = finalLogoutUrl;
    },

    switchUser: async () => {
        const { logoutUrl } = get();
        // Do not trigger ProtectedRoute redirect
        // set({ user: null, isLoading: false });

        const idToken = localStorage.getItem('id_token');

        localStorage.removeItem('access_token');
        localStorage.removeItem('refresh_token');
        localStorage.removeItem('token_expires_at');
        localStorage.removeItem('id_token');

        sessionStorage.setItem('gnoril_logout_intent', 'switch_user');

        let finalLogoutUrl = logoutUrl;
        // Append id_token_hint
        if (idToken) {
            const separator = finalLogoutUrl.includes('?') ? '&' : '?';
            finalLogoutUrl += `${separator}id_token_hint=${encodeURIComponent(idToken)}`;
        }

        // Redirect to logout, then to login with prompt=select_account
        // We pass the relative path as redirect parameter
        const loginPath = '/auth/login?prompt=select_account';
        const separator = finalLogoutUrl.includes('?') ? '&' : '?';
        window.location.href = `${finalLogoutUrl}${separator}redirect=${encodeURIComponent(loginPath)}`;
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
    const url = endpoint.startsWith('http')
        ? endpoint
        : `${API_BASE_URL}${endpoint.startsWith('/') ? endpoint : '/' + endpoint}`;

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

    // Inject Bearer Token
    const token = localStorage.getItem('access_token');
    if (token) {
        (defaultOptions.headers as Record<string, string>)['Authorization'] = `Bearer ${token}`;
    }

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
                const newToken = localStorage.getItem('access_token');
                if (newToken) {
                    (defaultOptions.headers as Record<string, string>)['Authorization'] = `Bearer ${newToken}`;
                }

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
    // Clear local state and Storage
    useAuthStore.setState({ user: null, isLoading: false });
    localStorage.removeItem('access_token');
    localStorage.removeItem('refresh_token');
    // Redirect to backend login endpoint
    window.location.href = loginUrl;
}

/**
 * Check if user is authenticated
 */
export function isAuthenticated(): boolean {
    return useAuthStore.getState().user !== null;
}
