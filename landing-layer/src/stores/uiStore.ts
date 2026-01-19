
import { create } from 'zustand';

interface UISidebarState {
    viewMode: 'chat' | 'highlights' | 'notes';
    activeNoteId: string | null;
    showAllSessions: boolean;
    isChatSidebarOpen: boolean;
    isTocSidebarOpen: boolean;
    isSettingsOpen: boolean;
    isBookInfoOpen: boolean;
    sidebarWidth: number;
    setViewMode: (mode: 'chat' | 'highlights' | 'notes') => void;
    setActiveNoteId: (noteId: string | null) => void;
    setShowAllSessions: (show: boolean) => void;
    setChatSidebarOpen: (open: boolean) => void;
    setTocSidebarOpen: (open: boolean) => void;
    setSettingsOpen: (open: boolean) => void;
    setBookInfoOpen: (open: boolean) => void;
    setSidebarWidth: (width: number) => void;
    resetUIState: () => void;
}

const defaultUIState = {
    viewMode: 'chat' as const,
    activeNoteId: null,
    showAllSessions: false,
    isChatSidebarOpen: false,
    isTocSidebarOpen: false,
    isSettingsOpen: false,
    isBookInfoOpen: false,
    sidebarWidth: 400,
};

export const useUIStore = create<UISidebarState>((set) => ({
    ...defaultUIState,

    setViewMode: (mode) => set((state) => ({
        viewMode: mode,
        activeNoteId: mode !== 'notes' ? null : state.activeNoteId,
    })),

    setActiveNoteId: (noteId) => set({ activeNoteId: noteId }),

    setShowAllSessions: (show) => set({ showAllSessions: show }),

    setChatSidebarOpen: (open) => set({ isChatSidebarOpen: open }),

    setTocSidebarOpen: (open) => set({ isTocSidebarOpen: open }),

    setSettingsOpen: (open) => set({ isSettingsOpen: open }),

    setBookInfoOpen: (open) => set({ isBookInfoOpen: open }),

    setSidebarWidth: (width) => set({ sidebarWidth: width }),

    resetUIState: () => set(defaultUIState),
}));
