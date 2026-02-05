import React, { useState, useEffect } from 'react';
import { useBookStore, useUIStore } from '@/stores';

import type { TOCItem } from '@/types/book';
import type { Annotation } from '@/types/annotation';
import type { Message } from '@/types/chat';
import { generateUUID } from '@/lib/utils';
import { ChatView } from './ChatView';
import { NotesView } from './NotesView';
import { HighlightsView } from './HighlightsView';
import { MessageSquare, Highlighter, NotebookPen } from 'lucide-react';

interface ChatSidebarProps {
    isOpen: boolean;
    onClose: () => void;
    // Selection props
    selectedSegments: { text: string; cfiRange: string }[];
    onRemoveSegment: (index: number) => void;
    onClearSegments: () => void;

    // Core Data
    toc: TOCItem[];
    annotations: Annotation[];
    bookKey: string;
    availableBooks?: {
        id: string;
        title: string;
        lastOpened: number;
        author?: string;
        isbn?: string;
        coverImage?: string;
    }[];

    // Navigation Callbacks
    width?: number;
    onNavigate?: (cfiRange: string) => void;
    onSwitchBook?: (bookId: string, context?: { type: 'note' | 'highlight'; id?: string }) => void;

    // Routing Props (Controlled State)
    currentSessionId?: string | null;
    currentNoteId?: string | null;
    viewMode?: 'chat' | 'highlights' | 'notes';

    // Route Change Callbacks
    onSessionChange?: (sessionId: string) => void;
    onNoteChange?: (noteId: string) => void;
    onViewModeChange?: (mode: 'chat' | 'highlights' | 'notes') => void;
    disableInput?: boolean;
}

export const ChatSidebar: React.FC<ChatSidebarProps> = ({
    isOpen,
    selectedSegments,
    onClearSegments,
    toc,
    annotations,
    width = 400,
    onNavigate,
    bookKey,
    availableBooks = [],
    onSwitchBook,
    currentSessionId: urlSessionId,
    currentNoteId: urlNoteId,
    viewMode: urlViewMode,
    onSessionChange,
    onNoteChange,
    onViewModeChange,
    disableInput = false
}) => {

    // --- Store Hooks ---
    const {
        createSession,
        addMessage,
        updateChatSession,
        deleteChatSession,
        addNote,
        updateNote,
        deleteNote,

    } = useBookStore();

    const {
        viewMode: storeViewMode,
        setViewMode,
        activeNoteId: storeActiveNoteId,
        setActiveNoteId: setActiveNoteIdUI
    } = useUIStore();

    // --- State Resolution ---

    const effectiveBookId = bookKey || 'default-book';

    // Priority: URL Prop > Store State > Default
    const effectiveViewMode = urlViewMode || storeViewMode || 'chat';
    const effectiveActiveNoteId = urlNoteId || storeActiveNoteId;

    const [currentSessionIdLocal, setCurrentSessionIdLocal] = useState<string | null>(null);
    const effectiveSessionId = urlSessionId || currentSessionIdLocal;
    const [streamingMessageId, setStreamingMessageId] = useState<string | null>(null);

    // Data Selection
    const notes = useBookStore(state => state.books[effectiveBookId]?.notes) || [];
    const sessions = useBookStore(state => state.books[effectiveBookId]?.chatSessions) || [];
    const [messages, setMessages] = useState<Message[]>([]);

    // --- Effects ---

    // Sync messages from store for the active session
    useEffect(() => {
        const session = sessions.find(s => s.id === effectiveSessionId);
        if (session) {
            setMessages(session.messages as Message[] || []);
        } else {
            setMessages([]);
        }
    }, [effectiveSessionId, sessions]);

    // --- Handlers ---

    // --- Mobile & Expanded State ---
    const [isMobile, setIsMobile] = useState(false);
    useEffect(() => {
        const checkMobile = () => setIsMobile(window.innerWidth < 1024);
        checkMobile();
        window.addEventListener('resize', checkMobile);
        return () => window.removeEventListener('resize', checkMobile);
    }, []);

    // Initial state: expanded on desktop, collapsed on mobile (only input visible)
    const [isExpanded, setIsExpanded] = useState(!isMobile);

    // Sync expanded state when screen size changes (expand if moving to desktop)
    useEffect(() => {
        if (!isMobile) setIsExpanded(true);
        else setIsExpanded(false);
    }, [isMobile]);

    // Minimal mode: purely input bar (Mobile & Collapsed)
    const isMinimal = isMobile && !isExpanded;


    // --- Handlers ---

    const handleSetViewMode = (mode: 'chat' | 'highlights' | 'notes') => {
        setStreamingMessageId(null);
        if (mode !== 'notes') {
            setActiveNoteIdUI(null);
        }
        setViewMode(mode);
        if (onViewModeChange) onViewModeChange(mode);
    };

    const handleSetActiveNoteId = (id: string | null) => {
        setActiveNoteIdUI(id);
        if (id) {
            if (onNoteChange) onNoteChange(id);
            if (effectiveViewMode !== 'notes') {
                handleSetViewMode('notes');
            }
        } else {
            // Navigate back to notes list (clears URL parameter)
            if (onViewModeChange) onViewModeChange('notes');
        }
    }

    const handleSetSessionId = (id: string | null) => {
        setCurrentSessionIdLocal(id);
        if (onSessionChange && id) onSessionChange(id);
    }

    const createNewSession = async () => {
        try {
            const newSession = await createSession(effectiveBookId, 'New Chat');
            handleSetSessionId(newSession.id);
            return newSession;
        } catch (e) {
            console.error("Failed to create new session", e);
        }
    }

    const [isProcessing, setIsProcessing] = useState(false);

    // Chat Message Handler
    const handleSendMessage = async (text: string, _images: string[], segments: { text: string; cfiRange: string }[], refs: Record<string, string>) => {
        console.log("ChatSidebar handleSendMessage:", { text });
        // Just expand if needed
        if (isMobile && !isExpanded) {
            setIsExpanded(true);
        }

        let activeId = effectiveSessionId;

        // 1. Create Session if needed
        if (!activeId || !sessions.find(s => s.id === activeId)) {
            const newSession = await createNewSession();
            if (!newSession) return;
            activeId = newSession.id;
        }

        // 2. Add User Message
        const userMsg: Message = {
            id: generateUUID(), // Placeholder, store uses API ID
            role: 'user',
            content: text,
            refs: refs || {},
            segments: segments.length > 0 ? segments : undefined
        };

        // Clear global segments selection after sending
        if (selectedSegments.length > 0) {
            onClearSegments();
        }

        // 3. Update Store (Async)
        await addMessage(effectiveBookId, activeId, userMsg);

        // Rename session if it's new or has default title
        // Note: currentSession might be undefined if it was just created and not yet in 'sessions' prop
        const currentSession = sessions.find(s => s.id === activeId);

        if (!currentSession || currentSession.title === 'New Chat' || currentSession.title === 'New Session' || currentSession.messages.length === 0) {
            const newTitle = text.slice(0, 30).trim() + (text.length > 30 ? '...' : '');
            updateChatSession(effectiveBookId, activeId, { title: newTitle });
        }

        setIsProcessing(true); // START LOADING

        // 4. Call RAG API
        try {
            const baseUrl = import.meta.env.VITE_RAG_API_URL || 'http://localhost:8081';
            const apiUrl = baseUrl.endsWith('/') ? `${baseUrl}rag_chat` : `${baseUrl}/rag_chat`;

            // Prepare context
            const history = (activeId === effectiveSessionId ? messages : [])
                .slice(-5)
                .map(m => `${m.role === 'user' ? 'User' : 'Assistant'}: ${m.content}`)
                .join('\n');

            const contextPayload = {
                chat_history: history,
                segments,
                refs
            };

            // Build the full query with selected text prepended
            let fullQuery = text;
            if (segments.length > 0) {
                const selectedTextBlock = segments.map(s => s.text).join('\n');
                fullQuery = `[Selected Text from Book]\n${selectedTextBlock}\n[End Selected Text]\n\nQuestion: ${text}`;
            }

            const response = await fetch(apiUrl, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'X-RAG-Token': import.meta.env.VITE_RAG_API_TOKEN || (window as any).ENV?.VITE_RAG_API_TOKEN || ''
                },
                body: JSON.stringify({
                    query: fullQuery,
                    context: JSON.stringify(contextPayload)
                })
            });

            if (!response.ok) {
                throw new Error('Failed to fetch response');
            }

            const data = await response.json();
            console.log("RAG API Response (Sidebar):", data);

            const aiMsg: Message = {
                id: generateUUID(),
                role: 'assistant',
                content: data.answer || "Sorry, I couldn't generate an answer.",
                sources: data.sources || []
            };
            await addMessage(effectiveBookId, activeId!, aiMsg);
            setStreamingMessageId(aiMsg.id);

        } catch (error) {
            console.error("Chat API Error:", error);
            const errorMsg: Message = {
                id: generateUUID(),
                role: 'assistant',
                content: "I'm having trouble connecting to the knowledge base right now. Please try again later."
            };
            await addMessage(effectiveBookId, activeId!, errorMsg);
            setStreamingMessageId(errorMsg.id);
        } finally {
            setIsProcessing(false); // STOP LOADING
        }
    };

    // --- Render ---

    const mobileExpandedClasses = isMobile && isExpanded ? 'shadow-[0_-8px_30px_rgba(0,0,0,0.12)] rounded-t-2xl max-h-[85vh]' : '';
    const backgroundClass = isMinimal ? 'bg-transparent' : 'bg-white';

    // Height logic:
    // Minimal: h-auto (just input)
    // Mobile Expanded: h-auto but constrained by max-h-[85vh] (shrink wraps or scrolls)
    // Desktop: h-full
    const heightClass = isMinimal ? 'h-auto' : (isMobile ? 'h-auto' : 'h-full');

    return (
        <div
            className={`shrink-0 text-zinc-900 flex flex-col transition-[width,opacity] duration-300 ease-in-out overflow-hidden ${backgroundClass} ${mobileExpandedClasses} ${isOpen ? 'opacity-100' : 'w-0 opacity-0 border-none'} ${heightClass}`}
            style={{ width: isOpen ? (isMobile ? '100%' : width) : 0 }}
        >
            {/* Main Navigation Toggles - Hidden in minimal mode */}
            {!isMinimal && (
                <div className="flex items-center gap-1 p-2 border-b border-zinc-100 bg-white shrink-0 justify-center relative">
                    <button
                        onClick={() => handleSetViewMode('chat')}
                        className={`flex-1 flex items-center justify-center gap-2 py-1.5 px-2 rounded-md text-xs font-medium transition-colors ${effectiveViewMode === 'chat' ? 'bg-primary/10 text-primary' : 'text-muted-foreground hover:bg-muted/50 hover:text-foreground'}`}
                    >
                        <MessageSquare size={14} />
                        Chat
                    </button>
                    <button
                        onClick={() => handleSetViewMode('highlights')}
                        className={`flex-1 flex items-center justify-center gap-2 py-1.5 px-2 rounded-md text-xs font-medium transition-colors ${effectiveViewMode === 'highlights' ? 'bg-primary/10 text-primary' : 'text-muted-foreground hover:bg-muted/50 hover:text-foreground'}`}
                    >
                        <Highlighter size={14} />
                        Highlights
                    </button>
                    <button
                        onClick={() => handleSetViewMode('notes')}
                        className={`flex-1 flex items-center justify-center gap-2 py-1.5 px-2 rounded-md text-xs font-medium transition-colors ${effectiveViewMode === 'notes' ? 'bg-primary/10 text-primary' : 'text-muted-foreground hover:bg-muted/50 hover:text-foreground'}`}
                    >
                        <NotebookPen size={14} />
                        Notes
                    </button>

                    {/* Mobile Collapse Button */}
                    {isMobile && isExpanded && (
                        <button
                            onClick={() => setIsExpanded(false)}
                            className="bg-zinc-100 p-1.5 rounded-full hover:bg-zinc-200 ml-1"
                            title="Minimize"
                        >
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="lucide lucide-chevron-down"><path d="m6 9 6 6 6-6" /></svg>
                        </button>
                    )}
                </div>
            )}

            {/* Content Area */}
            <div className={`flex-1 overflow-hidden relative flex flex-col ${isMinimal ? 'h-auto' : ''}`}>
                {effectiveViewMode === 'highlights' && !isMinimal ? (
                    <HighlightsView
                        annotations={annotations}
                        toc={toc}
                        onNavigate={onNavigate}
                    />
                ) : effectiveViewMode === 'notes' && !isMinimal ? (
                    <NotesView
                        notes={notes}
                        activeNoteId={effectiveActiveNoteId}
                        onSetActiveNoteId={handleSetActiveNoteId}
                        onUpdateNote={(id, updates) => updateNote(effectiveBookId, id, updates)}
                        onDeleteNote={(id) => {
                            deleteNote(effectiveBookId, id);
                            if (effectiveActiveNoteId === id) handleSetActiveNoteId(null);
                        }}
                        onNewNote={() => {
                            const newId = generateUUID();
                            addNote(effectiveBookId, {
                                id: newId,
                                title: 'Untitled Note',
                                content: '',
                                createdAt: Date.now(),
                                updatedAt: Date.now()
                            });
                            handleSetActiveNoteId(newId);
                        }}
                        bookId={effectiveBookId}
                        toc={toc}
                        annotations={annotations}
                        availableBooks={availableBooks}
                        onNavigate={onNavigate}
                        onSwitchBook={onSwitchBook}
                    />
                ) : (
                    <ChatView
                        messages={messages}
                        sessions={sessions}
                        currentSessionId={effectiveSessionId}

                        // Data
                        toc={toc}
                        annotations={annotations}
                        notes={notes}
                        availableBooks={availableBooks}
                        bookId={effectiveBookId}

                        // Selection
                        initialSelectedSegments={selectedSegments}

                        // Handlers
                        onSendMessage={handleSendMessage}
                        onSessionChange={handleSetSessionId}
                        onNewSession={createNewSession}
                        onDeleteAllSessions={() => {
                            sessions.forEach(s => deleteChatSession(effectiveBookId, s.id));
                            handleSetSessionId(null);
                        }}

                        // Navigation
                        onNavigate={onNavigate || (() => { })}
                        onSwitchBook={onSwitchBook || (() => { })}
                        onOpenNote={handleSetActiveNoteId}
                        isMinimal={isMinimal}
                        streamingMessageId={streamingMessageId}
                        onStreamComplete={() => setStreamingMessageId(null)}
                        isProcessing={isProcessing}
                        disableInput={disableInput}
                    />
                )}
            </div>
        </div>
    );
};
