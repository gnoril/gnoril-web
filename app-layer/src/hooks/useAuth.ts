import { useAuthStore } from '@/stores/authStore';

/**
 * Hook for accessing authentication state and actions
 */
export function useAuth() {
    const user = useAuthStore(state => state.user);
    const isLoading = useAuthStore(state => state.isLoading);
    const isInitialized = useAuthStore(state => state.isInitialized);
    const error = useAuthStore(state => state.error);
    const checkAuth = useAuthStore(state => state.checkAuth);
    const logout = useAuthStore(state => state.logout);
    const refreshToken = useAuthStore(state => state.refreshToken);
    const clearError = useAuthStore(state => state.clearError);
    const loginUrl = useAuthStore(state => state.loginUrl);

    return {
        // State
        user,
        isLoading,
        isInitialized,
        isAuthenticated: !!user,
        error,

        // Actions
        checkAuth,
        logout,
        refreshToken,
        clearError,

        // URLs
        loginUrl,

        // Helpers
        login: () => {
            window.location.href = loginUrl;
        },
    };
}
