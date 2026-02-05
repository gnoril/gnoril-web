import { create } from 'zustand';

// BroadcastChannel for cross-tab logout synchronization
const authChannel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('gnoril_auth') : null;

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
    authCheckPromise: Promise<void> | null;  // Track ongoing auth check

    // URLs
    loginUrl: string;
    logoutUrl: string;

    // Actions
    checkAuth: () => Promise<void>;
    logout: () => Promise<void>;
    switchUser: () => Promise<void>;
    clearError: () => void;
}

export const useAuthStore = create<AuthStore>((set, get) => ({
    user: null,
    isLoading: true,
    isInitialized: false,
    error: null,
    authCheckPromise: null,

    loginUrl: '/login',
    logoutUrl: `${API_BASE_URL}/auth/session/logout`,

    // Listen for cross-tab logout events
    checkAuth: async () => {
        console.log('[Auth] checkAuth called, current state:', { 
            user: get().user?.email, 
            isLoading: get().isLoading, 
            isInitialized: get().isInitialized 
        });
        
        // If already have a valid user and initialized, skip
        if (get().user !== null && get().isInitialized && !get().isLoading) {
            console.log('[Auth] Skipping - already authenticated');
            return;
        }
        
        // If an auth check is already in progress, wait for it
        if (get().authCheckPromise) {
            console.log('[Auth] Waiting for existing auth check...');
            await get().authCheckPromise;
            return;
        }
        
        // Check if we just logged in (within last 10 seconds) - cookie might not be sent yet
        const justLoggedInStr = sessionStorage.getItem('gnoril_just_logged_in');
        const loginTimestamp = justLoggedInStr ? parseInt(justLoggedInStr, 10) : 0;
        const isRecentLogin = loginTimestamp > 0 && (Date.now() - loginTimestamp < 10000);
        
        // Clear logout intent flag if user is attempting to login again
        if (isRecentLogin) {
            sessionStorage.removeItem('gnoril_logout_intent');
            console.log('[Auth] Cleared logout intent flag for fresh login attempt');
        }
        
        // Check if we're in the middle of a logout
        const isLoggingOut = sessionStorage.getItem('gnoril_logout_intent') === 'true';
        
        console.log('[Auth] Recent login:', isRecentLogin, 'isLoggingOut:', isLoggingOut, 'loginTimestamp:', loginTimestamp, 'now:', Date.now());
        
        // Don't run auth check if we're logging out - just mark as not authenticated
        if (isLoggingOut) {
            console.log('[Auth] Skipping - logout in progress');
            set({ user: null, isLoading: false, isInitialized: true });
            return;
        }
        
        // Force re-check auth if user is null (session may have changed)
        // This ensures we always verify when user is null
        const shouldCheck = get().user === null || !get().isInitialized || isRecentLogin;
        
        if (!shouldCheck) {
            console.log('[Auth] Skipping - user already authenticated and not recent login');
            return;
        }
        
        // Set loading state and create the auth check promise
        set({ isLoading: true, error: null });
        
        const checkPromise = (async () => {
            console.log('[Auth] Checking authentication...');
            let userData = null;
            
            try {
                const url = `${API_BASE_URL}/users/me`;
                console.log('[Auth] Calling:', url);
                const response = await fetch(url, {
                    method: 'GET',
                    headers: {
                        'Accept': 'application/json',
                    },
                    credentials: 'include',
                });
                console.log('[Auth] Response status:', response.status);
                console.log('[Auth] Response headers:', response.headers.get("content-type"));

                const contentType = response.headers.get("content-type");

                // Handle successful response with user data
                if (response.ok && contentType === 'application/json') {
                    userData = await response.json();
                    console.log('[Auth] Logged in user:', userData);
                    set({ user: userData, isLoading: false, isInitialized: true });
                    // Clear the recent login flag after successful auth
                    sessionStorage.removeItem('gnoril_just_logged_in');
                    return;
                }
                // Handle 401 - not logged in
                else if (response.status === 401) {
                    console.log('[Auth] Not logged in (401)');
                    
                    // If we just logged in recently, wait and retry once (cookie might not be sent yet)
                    if (isRecentLogin) {
                        console.log('[Auth] Just logged in recently, waiting 2s and retrying...');
                        await new Promise(r => setTimeout(r, 2000));
                        
                        // Retry the request
                        const retryResponse = await fetch(url, {
                            method: 'GET',
                            headers: { 'Accept': 'application/json' },
                            credentials: 'include',
                        });
                        
                        console.log('[Auth] Retry response status:', retryResponse.status);
                        
                        if (retryResponse.ok) {
                            userData = await retryResponse.json();
                            console.log('[Auth] Retry succeeded, user:', userData);
                            set({ user: userData, isLoading: false, isInitialized: true });
                            sessionStorage.removeItem('gnoril_just_logged_in');
                            return;
                        }
                    }
                    
                    // Still not authenticated - clear state
                    // Don't clear gnoril_just_logged_in here - login should have already set it if needed
                    set({ user: null, isLoading: false, isInitialized: true });
                }
                // Handle non-JSON responses (error pages, HTML)
                else {
                    console.log('[Auth] Auth check failed with status:', response.status);
                    console.log('[Auth] Response type:', contentType);
                    
                    // Try to parse as JSON anyway in case content-type is wrong
                    const text = await response.text();
                    if (text.includes('{') && text.includes('}')) {
                        try {
                            const data = JSON.parse(text);
                            if (data.session_token || data.success === false) {
                                // This might be a Kratos flow response - user not fully authenticated
                                console.log('[Auth] Got Kratos flow response, treating as not authenticated');
                                set({ user: null, isLoading: false, isInitialized: true });
                            }
                        } catch {
                            // Not JSON, treat as error
                            set({ user: null, isLoading: false, isInitialized: true });
                        }
                    } else {
                        set({ user: null, isLoading: false, isInitialized: true });
                    }
                }
            } catch (error) {
                console.error('[Auth] Auth check failed', error);
                set({
                    user: null,
                    isLoading: false,
                    isInitialized: true,
                    error: 'Failed to check authentication status'
                });
            } finally {
                // Clear the promise reference after completion
                set({ authCheckPromise: null });
            }
        })();
        
        // Store the promise so other calls can wait for it
        set({ authCheckPromise: checkPromise });
        
        await checkPromise;
    },

    logout: async () => {
        const { logoutUrl } = get();

        // Mark that we're logging out - prevents race conditions with checkAuth
        sessionStorage.setItem('gnoril_logout_intent', 'true');

        // Broadcast logout event to all other tabs
        authChannel?.postMessage({ type: 'logout' });

        // Clear user state IMMEDIATELY to prevent stale session data
        set({ user: null, isLoading: false, isInitialized: false, authCheckPromise: null });

        // Clear any stored session data (browser will handle HttpOnly cookies automatically)
        sessionStorage.removeItem('gnoril_switch_user_intent');

        try {
            // Call logout endpoint
            await fetch(logoutUrl, {
                method: 'POST',
                credentials: 'include',
            });
        } catch (error) {
            console.error('Logout endpoint call failed:', error);
        }

        // Use replace to do a hard navigation that stops all React rendering
        // This prevents Dashboard from mounting and checking auth
        window.location.replace('/login');
    },

    switchUser: async () => {
        const { logoutUrl, loginUrl } = get();

        // Mark intent to switch user
        sessionStorage.setItem('gnoril_switch_user_intent', 'true');
        
        // Clear user state
        set({ user: null, isLoading: false });

        try {
            // Call logout endpoint to clear server-side session
            await fetch(logoutUrl, {
                method: 'POST',
                credentials: 'include',
            });
        } catch (error) {
            console.error('Logout endpoint call failed:', error);
        }

        // Redirect to login with prompt=select_account
        const switchLoginUrl = `${loginUrl}?prompt=select_account`;
        window.location.href = switchLoginUrl;
    },

    clearError: () => set({ error: null }),
}));

// ============================================================================
// Global 401 Handler - Simplified for cookie-based auth
// ============================================================================

/**
 * Enhanced fetch that handles 401 errors globally for cookie-based auth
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

    try {
        let response = await fetch(url, defaultOptions);

        // Handle 401 - redirect to login with current URL as return_to
        if (response.status === 401) {
            console.log("Session expired, redirecting to login");
            redirectToLogin(url);
        }

        return response;
    } catch (error) {
        console.error(`API Call failed: ${url}`, error);
        throw error;
    }
}

/**
 * Redirect to login page with return_to parameter
 */
export function redirectToLogin(returnTo?: string) {
    // Clear local state
    useAuthStore.setState({ user: null, isLoading: false });
    
    // Build return_to URL parameter
    const currentPath = returnTo || window.location.pathname + window.location.search;
    const frontendLoginUrl = `/login?return_to=${encodeURIComponent(currentPath)}`;
    
    // Redirect to frontend login page with return_to parameter
    window.location.href = frontendLoginUrl;
}

/**
 * Check if user is authenticated
 */
export function isAuthenticated(): boolean {
    return useAuthStore.getState().user !== null;
}