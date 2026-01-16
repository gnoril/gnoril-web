import { create } from 'zustand';
import {
    fetchNotes, createNote, updateNote, deleteNote,
    fetchAnnotations, createAnnotation,
    fetchChatHistory, createChatMessage, createChatSession,
    updateReadingProgress as updateReadingProgressApi,
    fetchReadingProgress
} from '@/services/api';

// ============ Types ============

export interface Message {
    id: string;
    role: 'user' | 'assistant';
    content: string;
    refs?: Record<string, string>;
    segments?: { text: string; cfiRange: string }[];
    references?: { id: string; text: string; score: number }[];
    createdAt?: number;
}

export interface ChatSession {
    id: string;
    title: string;
    messages: Message[];
    createdAt: number;
    updatedAt: number;
}

export interface Note {
    id: string;
    title: string;
    content: string;
    createdAt: number;
    updatedAt: number;
}

export interface Annotation {
    cfiRange: string;
    type: 'highlight' | 'note';
    style?: 'background' | 'text' | 'underline' | 'strike';
    color: string;
    note?: string;
    text?: string;
    chapter?: string;
    // For PDF visual highlighting: relative coordinates (0-100%)
    rects?: { x: number; y: number; w: number; h: number }[];
}

// Per-book data stored in localStorage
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

// Create default book data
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

// ============ Store Interface ============

interface BookStore {
    // All books' data, keyed by bookId
    books: Record<string, BookData>;

    // Currently active book
    currentBookId: string | null;

    // ============ Book Selection ============
    setCurrentBook: (bookId: string) => void;
    getCurrentBookData: () => BookData | null;

    // ============ Notes ============
    addNote: (bookId: string, note: Note) => void;
    updateNote: (bookId: string, noteId: string, updates: Partial<Note>) => void;
    deleteNote: (bookId: string, noteId: string) => void;
    getNotes: (bookId: string) => Note[];

    // ============ Annotations ============
    addAnnotation: (bookId: string, annotation: Annotation) => void;
    updateAnnotation: (bookId: string, cfiRange: string, updates: Partial<Annotation>) => void;
    deleteAnnotation: (bookId: string, cfiRange: string) => void;
    getAnnotations: (bookId: string) => Annotation[];

    // ============ Chat Sessions ============
    addChatSession: (bookId: string, session: ChatSession) => void;
    updateChatSession: (bookId: string, sessionId: string, updates: Partial<ChatSession>) => Promise<void>;
    deleteChatSession: (bookId: string, sessionId: string) => void;
    getChatSessions: (bookId: string) => ChatSession[];
    createSession: (bookId: string, title?: string) => Promise<ChatSession>;
    setCurrentSessionId: (bookId: string, sessionId: string | null) => void;
    getCurrentSessionId: (bookId: string) => string | null;

    // ============ Messages ============
    addMessage: (bookId: string, sessionId: string, message: Message) => void;
    addLocalMessage: (bookId: string, sessionId: string, message: Message) => void;
    updateMessage: (bookId: string, sessionId: string, messageId: string, updates: Partial<Message>) => void;
    getMessages: (bookId: string, sessionId: string) => Message[];

    // ============ Tag Usage ============
    incrementTagUsage: (bookId: string, tag: string) => void;
    getTagUsageFrequency: (bookId: string) => Record<string, number>;

    // ============ Reading Progress ============
    updateReadingProgress: (bookId: string, cfi: string, scale?: number, progressPercent?: number) => void;
    getReadingProgress: (bookId: string) => { currentCfi: string; lastRead: number; scale?: number } | null;

    // ============ Initialization ============
    initializeBook: (bookId: string) => Promise<void>;
    loadBookData: (bookId: string) => Promise<void>;
}

const saveTimeouts: Record<string, ReturnType<typeof setTimeout>> = {};

// ============ Store Implementation ============

export const useBookStore = create<BookStore>((set, get) => ({
    books: {},
    currentBookId: null,

    // ============ Book Selection ============
    setCurrentBook: (bookId) => {
        set({ currentBookId: bookId });
        // Trigger load
        get().loadBookData(bookId);
    },

    getCurrentBookData: () => {
        const { books, currentBookId } = get();
        return currentBookId ? books[currentBookId] : null;
    },

    // ============ Initialization & Loading ============
    initializeBook: async (bookId) => {
        // Just ensure structure exists
        const { books } = get();
        if (!books[bookId]) {
            set((state) => ({
                books: { ...state.books, [bookId]: createDefaultBookData() }
            }));
        }
    },

    loadBookData: async (bookId) => {
        // Ensure initialized
        get().initializeBook(bookId);

        try {
            // Parallel fetch
            const [notesRes, annotationsRes, chatRes, progressRes] = await Promise.all([
                fetchNotes(bookId).catch(() => ({ notes: [] })),
                fetchAnnotations(bookId).catch(() => ({ annotations: [] })),
                fetchChatHistory(bookId).catch(() => ({ sessions: [] })),
                fetchReadingProgress(bookId).catch(() => null)
            ]);

            set((state) => ({
                books: {
                    ...state.books,
                    [bookId]: {
                        ...state.books[bookId],
                        notes: notesRes.notes || [],
                        annotations: (annotationsRes.annotations || []).map((a: any) => ({
                            ...a,
                            // Handle both snake_case (legacy/DB?) and camelCase (proto JSON default)
                            rects: (a.rectsJson || a.rects_json) ? JSON.parse(a.rectsJson || a.rects_json) : undefined,
                            cfiRange: a.cfiRange || a.cfi_range // Ensure cfiRange is mapped if backend returns snake_case
                        })),
                        chatSessions: chatRes.sessions || [], // Check mapping if API returns sessions
                        readingProgress: progressRes ? {
                            currentCfi: progressRes.current_cfi,
                            lastRead: progressRes.last_read_at ? new Date(progressRes.last_read_at).getTime() : Date.now(),
                            scale: progressRes.scale
                        } : state.books[bookId].readingProgress
                    }
                }
            }));
        } catch (e) {
            console.error("Failed to load book data", e);
        }
    },

    // ============ Notes ============
    addNote: async (bookId, note) => {
        try {
            // Optimistic update or wait? Let's wait for ID from server
            const newNote = await createNote(bookId, note.content, note.title);

            // Map backend note to store note if field names differ?
            // Backend: id, title, content, created_at...
            // Store Note: id, title, content, createdAt (number)
            // Need mapping if backend returns ISO strings.
            const mappedNote: Note = {
                id: newNote.id,
                title: newNote.title,
                content: newNote.content,
                createdAt: new Date(newNote.created_at).getTime(),
                updatedAt: new Date(newNote.updated_at).getTime()
            };

            set((state) => {
                const bookData = state.books[bookId] || createDefaultBookData();
                return {
                    books: {
                        ...state.books,
                        [bookId]: {
                            ...bookData,
                            notes: [...bookData.notes, mappedNote]
                        }
                    }
                };
            });
        } catch (e) {
            console.error("Failed to add note", e);
        }
    },

    updateNote: async (bookId, noteId, updates) => {
        try {
            // Call API
            await updateNote(noteId, updates.content || '', updates.title);

            set((state) => {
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
            });
        } catch (e) {
            console.error("Failed to update note", e);
        }
    },

    deleteNote: async (bookId, noteId) => {
        try {
            await deleteNote(noteId);
            set((state) => {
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
            });
        } catch (e) {
            console.error("Failed to delete note", e);
        }
    },

    getNotes: (bookId) => {
        const { books } = get();
        return books[bookId]?.notes || [];
    },

    // ============ Annotations ============
    addAnnotation: async (bookId, annotation) => {
        try {
            await createAnnotation(bookId, {
                cfiRange: annotation.cfiRange,
                type: annotation.type,
                text: annotation.text || '',
                color: annotation.color,
                note: annotation.note,
                rectsJson: annotation.rects ? JSON.stringify(annotation.rects) : "[]"
            });
            // Reload to get ID? Or just add locally?
            // Store uses cfiRange as key sometimes? No, array.
            // Let's add locally.
            set((state) => {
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
            });
        } catch (e) {
            console.error("Failed to add annotation", e);
        }
    },

    updateAnnotation: async (bookId, cfiRange, updates) => set((state) => {
        // TODO: Implement API update for annotation (requires ID, store currently uses CFI)
        // For MVP, just update local state
        const bookData = state.books[bookId];
        if (!bookData) return state;
        return {
            books: {
                ...state.books,
                [bookId]: {
                    ...bookData,
                    annotations: bookData.annotations.map(a =>
                        a.cfiRange === cfiRange ? { ...a, ...updates } : a
                    ),
                },
            },
        };
    }),

    deleteAnnotation: async (bookId, cfiRange) => set((state) => {
        // TODO: Implement API delete (requires ID)
        const bookData = state.books[bookId];
        if (!bookData) return state;
        return {
            books: {
                ...state.books,
                [bookId]: {
                    ...bookData,
                    annotations: bookData.annotations.filter(a => a.cfiRange !== cfiRange),
                },
            },
        };
    }),

    getAnnotations: (bookId) => {
        const { books } = get();
        return books[bookId]?.annotations || [];
    },

    // ============ Chat Sessions (Placeholder - kept local-ish for now or basic integration) ============
    addChatSession: (bookId, session) => set((state) => {
        const bookData = state.books[bookId] || createDefaultBookData();
        return {
            books: {
                ...state.books,
                [bookId]: {
                    ...bookData,
                    chatSessions: [...bookData.chatSessions, session],
                },
            },
        };
    }),

    updateChatSession: async (bookId, sessionId, updates) => {
        // Update local state optimistically
        set((state) => {
            const bookData = state.books[bookId];
            if (!bookData) return state;
            return {
                books: {
                    ...state.books,
                    [bookId]: {
                        ...bookData,
                        chatSessions: bookData.chatSessions.map(s =>
                            s.id === sessionId ? { ...s, ...updates, updatedAt: Date.now() } : s
                        ),
                    },
                },
            };
        });

        // Persist to backend if title is being updated
        if (updates.title) {
            try {
                const { updateChatSession: updateChatSessionAPI } = await import('@/services/api');
                await updateChatSessionAPI(sessionId, updates.title);
            } catch (e) {
                console.error("Failed to update chat session title:", e);
                // Revert optimistic update on error
                set((state) => {
                    const bookData = state.books[bookId];
                    if (!bookData) return state;
                    const originalSession = bookData.chatSessions.find(s => s.id === sessionId);
                    if (!originalSession) return state;
                    return {
                        books: {
                            ...state.books,
                            [bookId]: {
                                ...bookData,
                                chatSessions: bookData.chatSessions.map(s =>
                                    s.id === sessionId ? originalSession : s
                                ),
                            },
                        },
                    };
                });
            }
        }
    },

    deleteChatSession: (bookId, sessionId) => set((state) => {
        const bookData = state.books[bookId];
        if (!bookData) return state;
        return {
            books: {
                ...state.books,
                [bookId]: {
                    ...bookData,
                    chatSessions: bookData.chatSessions.filter(s => s.id !== sessionId),
                },
            },
        };
    }),

    getChatSessions: (bookId) => {
        const { books } = get();
        return books[bookId]?.chatSessions || [];
    },

    createSession: async (bookId, title) => {
        try {
            const res = await createChatSession(bookId, title);
            const newSession: ChatSession = {
                id: res.id,
                title: res.title,
                messages: [],
                createdAt: res.createdAt ? new Date(res.createdAt).getTime() : Date.now(),
                updatedAt: res.updatedAt ? new Date(res.updatedAt).getTime() : Date.now()
            };

            set((state) => {
                const bookData = state.books[bookId] || createDefaultBookData();
                return {
                    books: {
                        ...state.books,
                        [bookId]: {
                            ...bookData,
                            chatSessions: [...bookData.chatSessions, newSession],
                        },
                    },
                };
            });
            return newSession;
        } catch (e) {
            console.error("Failed to create session", e);
            throw e;
        }
    },

    setCurrentSessionId: async (bookId, sessionId) => {
        set((state) => {
            const bookData = state.books[bookId] || createDefaultBookData();
            return {
                books: {
                    ...state.books,
                    [bookId]: {
                        ...bookData,
                        currentSessionId: sessionId,
                    },
                },
            };
        });

        // Lazy load messages if selecting a session
        if (sessionId) {
            const { books } = get();
            const session = books[bookId]?.chatSessions.find(s => s.id === sessionId);
            // If explicit empty check logic is desired (e.g. check if fetched flag exists), add it.
            // For now, if empty, we fetch.
            if (session && (!session.messages || session.messages.length === 0)) {
                try {
                    const { fetchChatMessages } = await import('@/services/api'); // Dynamic import for fetchChatMessages
                    const res = await fetchChatMessages(sessionId);
                    const messages = (res.messages || []).map((m: any) => ({
                        id: m.id,
                        role: m.role,
                        content: m.content,
                        refs: (m.refsJson || m.refs_json) ? JSON.parse(m.refsJson || m.refs_json) : undefined,
                        createdAt: m.createdAt, // Ensure date handling if needed
                    }));

                    set((state) => {
                        const bookData = state.books[bookId];
                        return {
                            books: {
                                ...state.books,
                                [bookId]: {
                                    ...bookData,
                                    chatSessions: bookData.chatSessions.map(s =>
                                        s.id === sessionId ? { ...s, messages } : s
                                    )
                                }
                            }
                        };
                    });
                } catch (e) {
                    console.error("Failed to load session messages", e);
                }
            }
        }
    },

    getCurrentSessionId: (bookId) => {
        const { books } = get();
        return books[bookId]?.currentSessionId || null;
    },

    // ============ Messages ============
    addMessage: async (bookId, sessionId, message) => {
        try {
            // Send to API
            const res = await createChatMessage(sessionId, message.content, message.role, message.refs);

            const finalMsg: Message = {
                id: res.id,
                role: res.role,
                content: res.content,
                refs: (res.refsJson || res.refs_json) ? JSON.parse(res.refsJson || res.refs_json) : undefined,
                createdAt: res.createdAt ? new Date(res.createdAt).getTime() : Date.now()
            };

            // Update local state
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
                                    ? { ...s, messages: [...(s.messages || []), finalMsg], updatedAt: Date.now() }
                                    : s
                            ),
                        },
                    },
                };
            });
        } catch (e) {
            console.error("Failed to send message", e);
        }
    },

    // Add message locally without API call (for streaming placeholders)
    addLocalMessage: (bookId, sessionId, message) => {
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
                                ? { ...s, messages: [...(s.messages || []), message], updatedAt: Date.now() }
                                : s
                        ),
                    },
                },
            };
        });
    },

    updateMessage: (bookId, sessionId, messageId, updates) => {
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
                                ? {
                                    ...s,
                                    messages: (s.messages || []).map(m =>
                                        m.id === messageId ? { ...m, ...updates } : m
                                    )
                                }
                                : s
                        ),
                    },
                },
            };
        });
    },

    getMessages: (bookId, sessionId) => {
        const { books } = get();
        const session = books[bookId]?.chatSessions.find(s => s.id === sessionId);
        return session?.messages || [];
    },

    // ============ Tag Usage ============
    incrementTagUsage: (bookId, tag) => set((state) => {
        const bookData = state.books[bookId] || createDefaultBookData();
        const currentCount = bookData.tagUsageFrequency[tag] || 0;
        return {
            books: {
                ...state.books,
                [bookId]: {
                    ...bookData,
                    tagUsageFrequency: {
                        ...bookData.tagUsageFrequency,
                        [tag]: currentCount + 1,
                    },
                },
            },
        };
    }),

    getTagUsageFrequency: (bookId) => {
        const { books } = get();
        return books[bookId]?.tagUsageFrequency || {};
    },

    // ============ Reading Progress ============
    // ============ Reading Progress ============
    updateReadingProgress: (bookId, cfi, scale, progressPercent) => {
        // 1. Optimistic Update (Immediate)
        set((state) => {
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
                        },
                    },
                },
            };
        });

        // 2. Debounced Backend Update
        // Clear existing timer for this book
        if (saveTimeouts[bookId]) {
            clearTimeout(saveTimeouts[bookId]);
        }

        // Set new timer (2 seconds debounce)
        saveTimeouts[bookId] = setTimeout(async () => {
            try {
                await updateReadingProgressApi(bookId, {
                    current_cfi: cfi,
                    progress_percent: progressPercent || 0,
                    scale: scale || 1.0
                });
                delete saveTimeouts[bookId]; // Cleanup
            } catch (e) {
                console.error(`Failed to separate background save for book ${bookId}`, e);
            }
        }, 2000);
    },

    getReadingProgress: (bookId) => {
        const { books } = get();
        return books[bookId]?.readingProgress || null;
    },
}));
