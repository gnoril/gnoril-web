
import { create } from 'zustand';
import type { Note } from '@/types/note';
import type { Annotation } from '@/types/annotation';
import type { ChatSession, Message } from '@/types/chat';

// ============ Types ============
export interface BookData {
    notes: Note[];
    annotations: Annotation[];
    chatSessions: ChatSession[];
    currentSessionId: string | null;
    tagUsageFrequency: Record<string, number>;
    readingProgress: {
        currentCfi: string;
        lastRead: number;
        scale?: number;
    };
}

const createDefaultBookData = (): BookData => ({
    notes: [],
    annotations: [],
    chatSessions: [],
    currentSessionId: null,
    tagUsageFrequency: {},
    readingProgress: {
        currentCfi: '',
        lastRead: Date.now(),
    },
});

interface BookStore {
    books: Record<string, BookData>;
    currentBookId: string | null;

    setCurrentBook: (bookId: string) => void;
    getCurrentBookData: () => BookData | null;

    addNote: (bookId: string, note: Note) => void;
    updateNote: (bookId: string, noteId: string, updates: Partial<Note>) => void;
    deleteNote: (bookId: string, noteId: string) => void;
    getNotes: (bookId: string) => Note[];

    addAnnotation: (bookId: string, annotation: Annotation) => void;
    updateAnnotation: (bookId: string, cfiRange: string, updates: Partial<Annotation>) => void;
    deleteAnnotation: (bookId: string, cfiRange: string) => void;
    getAnnotations: (bookId: string) => Annotation[];

    addChatSession: (bookId: string, session: ChatSession) => void;
    updateChatSession: (bookId: string, sessionId: string, updates: Partial<ChatSession>) => void;
    deleteChatSession: (bookId: string, sessionId: string) => void;
    getChatSessions: (bookId: string) => ChatSession[];
    createSession: (bookId: string, title?: string) => Promise<ChatSession>;
    setCurrentSessionId: (bookId: string, sessionId: string | null) => void;
    getCurrentSessionId: (bookId: string) => string | null;

    addMessage: (bookId: string, sessionId: string, message: Message) => Promise<void>;
    getMessages: (bookId: string, sessionId: string) => Message[];

    incrementTagUsage: (bookId: string, tag: string) => void;
    getTagUsageFrequency: (bookId: string) => Record<string, number>;

    updateReadingProgress: (bookId: string, cfi: string, scale?: number, progressPercent?: number) => void;
    getReadingProgress: (bookId: string) => { currentCfi: string; lastRead: number; scale?: number } | null;

    initializeBook: (bookId: string) => Promise<void>;
}

export const useBookStore = create<BookStore>((set, get) => ({
    books: {},
    currentBookId: null,

    setCurrentBook: (bookId) => {
        set({ currentBookId: bookId });
    },

    getCurrentBookData: () => {
        const { books, currentBookId } = get();
        return currentBookId ? books[currentBookId] : null;
    },

    initializeBook: async (bookId) => {
        const { books } = get();
        if (!books[bookId]) {
            set((state) => ({
                books: { ...state.books, [bookId]: createDefaultBookData() }
            }));
        }
    },

    // Notes
    addNote: (bookId, note) => set((state) => {
        const bookData = state.books[bookId] || createDefaultBookData();
        return {
            books: {
                ...state.books,
                [bookId]: {
                    ...bookData,
                    notes: [...bookData.notes, note]
                }
            }
        };
    }),

    updateNote: (bookId, noteId, updates) => set((state) => {
        const bookData = state.books[bookId];
        if (!bookData) return state;
        return {
            books: {
                ...state.books,
                [bookId]: {
                    ...bookData,
                    notes: bookData.notes.map(n =>
                        n.id === noteId ? { ...n, ...updates, updatedAt: Date.now() } : n
                    )
                }
            }
        };
    }),

    deleteNote: (bookId, noteId) => set((state) => {
        const bookData = state.books[bookId];
        if (!bookData) return state;
        return {
            books: {
                ...state.books,
                [bookId]: {
                    ...bookData,
                    notes: bookData.notes.filter(n => n.id !== noteId)
                }
            }
        };
    }),

    getNotes: (bookId) => get().books[bookId]?.notes || [],

    // Annotations
    addAnnotation: (bookId, annotation) => set((state) => {
        const bookData = state.books[bookId] || createDefaultBookData();
        return {
            books: {
                ...state.books,
                [bookId]: {
                    ...bookData,
                    annotations: [...bookData.annotations, annotation]
                }
            }
        };
    }),

    updateAnnotation: (bookId, cfiRange, updates) => set((state) => {
        const bookData = state.books[bookId];
        if (!bookData) return state;
        return {
            books: {
                ...state.books,
                [bookId]: {
                    ...bookData,
                    annotations: bookData.annotations.map(a =>
                        a.cfiRange === cfiRange ? { ...a, ...updates } : a
                    )
                }
            }
        };
    }),

    deleteAnnotation: (bookId, cfiRange) => set((state) => {
        const bookData = state.books[bookId];
        if (!bookData) return state;
        return {
            books: {
                ...state.books,
                [bookId]: {
                    ...bookData,
                    annotations: bookData.annotations.filter(a => a.cfiRange !== cfiRange)
                }
            }
        };
    }),

    getAnnotations: (bookId) => get().books[bookId]?.annotations || [],

    // Chat
    addChatSession: (bookId, session) => set((state) => {
        const bookData = state.books[bookId] || createDefaultBookData();
        return {
            books: {
                ...state.books,
                [bookId]: {
                    ...bookData,
                    chatSessions: [...bookData.chatSessions, session]
                }
            }
        };
    }),

    updateChatSession: (bookId, sessionId, updates) => set((state) => {
        const bookData = state.books[bookId];
        if (!bookData) return state;
        return {
            books: {
                ...state.books,
                [bookId]: {
                    ...bookData,
                    chatSessions: bookData.chatSessions.map(s =>
                        s.id === sessionId ? { ...s, ...updates, updatedAt: Date.now() } : s
                    )
                }
            }
        };
    }),

    deleteChatSession: (bookId, sessionId) => set((state) => {
        const bookData = state.books[bookId];
        if (!bookData) return state;
        return {
            books: {
                ...state.books,
                [bookId]: {
                    ...bookData,
                    chatSessions: bookData.chatSessions.filter(s => s.id !== sessionId)
                }
            }
        };
    }),

    getChatSessions: (bookId) => get().books[bookId]?.chatSessions || [],

    createSession: async (bookId, title) => {
        const newSession: ChatSession = {
            id: crypto.randomUUID(),
            title: title || 'New Session',
            messages: [],
            createdAt: Date.now(),
            updatedAt: Date.now()
        };
        get().addChatSession(bookId, newSession);
        return newSession;
    },

    setCurrentSessionId: (bookId, sessionId) => set((state) => {
        const bookData = state.books[bookId] || createDefaultBookData();
        return {
            books: {
                ...state.books,
                [bookId]: {
                    ...bookData,
                    currentSessionId: sessionId
                }
            }
        };
    }),

    getCurrentSessionId: (bookId) => get().books[bookId]?.currentSessionId || null,

    addMessage: async (bookId, sessionId, message) => {
        // Simulate async
        await new Promise(r => setTimeout(r, 100));
        set((state) => {
            const bookData = state.books[bookId];
            if (!bookData) return state;
            return {
                books: {
                    ...state.books,
                    [bookId]: {
                        ...bookData,
                        chatSessions: bookData.chatSessions.map(s =>
                            s.id === sessionId
                                ? { ...s, messages: [...s.messages, message], updatedAt: Date.now() }
                                : s
                        )
                    }
                }
            };
        });
    },

    getMessages: (bookId, sessionId) => {
        const { books } = get();
        const session = books[bookId]?.chatSessions.find(s => s.id === sessionId);
        return session?.messages || [];
    },

    incrementTagUsage: (bookId, tag) => set((state) => {
        const bookData = state.books[bookId] || createDefaultBookData();
        return {
            books: {
                ...state.books,
                [bookId]: {
                    ...bookData,
                    tagUsageFrequency: {
                        ...bookData.tagUsageFrequency,
                        [tag]: (bookData.tagUsageFrequency[tag] || 0) + 1
                    }
                }
            }
        };
    }),

    getTagUsageFrequency: (bookId) => get().books[bookId]?.tagUsageFrequency || {},

    updateReadingProgress: (bookId, cfi, scale, _progressPercent) => set((state) => {
        const bookData = state.books[bookId] || createDefaultBookData();
        return {
            books: {
                ...state.books,
                [bookId]: {
                    ...bookData,
                    readingProgress: {
                        currentCfi: cfi,
                        lastRead: Date.now(),
                        scale: scale !== undefined ? scale : bookData.readingProgress?.scale
                    }
                }
            }
        };
    }),

    getReadingProgress: (bookId) => get().books[bookId]?.readingProgress || null,
}));
