import { createContext, useContext, useCallback, type ReactNode } from 'react';
import { useUnifiedSync, type WSMessage } from '@/hooks/useUnifiedSync';
import { useBookStore, useAuthStore } from '@/stores';

type UnifiedSyncContextType = ReturnType<typeof useUnifiedSync>;

const UnifiedSyncContext = createContext<UnifiedSyncContextType | null>(null);

// Global provider, no bookId prop needed
export const UnifiedSyncProvider = ({ children }: { children: ReactNode }) => {
    const { handleUnifiedSync } = useBookStore();
    const isAuthenticated = useAuthStore(state => !!state.user);

    const handleSync = useCallback((msg: WSMessage) => {
        handleUnifiedSync(msg);
    }, [handleUnifiedSync]);

    const handleAck = useCallback((msg: WSMessage) => {
        // Ack also handled by unified sync logic in store (or ignored if not needed)
        // Store implementation handles 'ack' type now
        handleUnifiedSync(msg);
    }, [handleUnifiedSync]);

    const sync = useUnifiedSync({
        enabled: isAuthenticated,
        onSync: handleSync,
        onAck: handleAck
    });

    return (
        <UnifiedSyncContext.Provider value={sync}>
            {children}
        </UnifiedSyncContext.Provider>
    );
};

export const useUnifiedSyncContext = () => {
    const context = useContext(UnifiedSyncContext);
    if (!context) {
        throw new Error('useUnifiedSyncContext must be used within a UnifiedSyncProvider');
    }
    return context;
};
