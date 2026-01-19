
import { create } from 'zustand';

interface User {
    id: string;
    email: string;
    name?: string;
    picture?: string;
}

interface AuthState {
    user: User | null;
    isLoading: boolean;
    isInitialized: boolean;
    error: string | null;
    loginUrl: string;

    checkAuth: () => Promise<void>;
    logout: () => Promise<void>;
    refreshToken: () => Promise<void>;
    clearError: () => void;
}

export const useAuthStore = create<AuthState>((set) => ({
    user: null,
    isLoading: false,
    isInitialized: false,
    error: null,
    loginUrl: '/auth/login',

    checkAuth: async () => {
        set({ isLoading: true });
        try {
            // TODO: Implement actual API call
            set({ isInitialized: true });
        } catch (error) {
            set({ error: 'Failed to authenticate', isInitialized: true });
        } finally {
            set({ isLoading: false });
        }
    },
    logout: async () => {
        set({ user: null });
    },
    refreshToken: async () => {
        // TODO: Implement token refresh
    },
    clearError: () => set({ error: null }),
}));
