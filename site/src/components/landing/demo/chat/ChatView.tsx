
import React, { useState, useEffect, useRef } from 'react';
import { useBookStore } from '@/stores';
import { useTagNavigation } from '@/hooks/useTagNavigation';
import { MessageBubble } from './MessageBubble';
import { ChatInput } from './ChatInput';
import { SessionList } from './SessionList';
import { MentionSearch } from './MentionSearch';
import type { TOCItem, Message, SelectedSegment } from '@/types';
import type { SearchMode } from '@/types/chat';

interface ChatViewProps {
    toc: TOCItem[];
    onNavigate: (href: string) => void;
    currentBookId: string;
    bookTitle: string;
    onAddNote: (note: string) => void; // Shortcut to create note from chat?
}

export const ChatView: React.FC<ChatViewProps> = ({
    toc,
    onNavigate,
    currentBookId,
    bookTitle: _bookTitle
}) => {
    // Store
    const {
        getChatSessions,
        createSession,
        setCurrentSessionId,
        getCurrentSessionId,
        addMessage,
        getMessages,
        deleteChatSession,
        getNotes,
        getAnnotations,
        books
    } = useBookStore();

    // Local State
    const [inputValue, setInputValue] = useState('');
    const [isTyping, setIsTyping] = useState(false);
    const [selectedSegments, setSelectedSegments] = useState<SelectedSegment[]>([]);
    const [attachedImages, setAttachedImages] = useState<string[]>([]);
    const messagesEndRef = useRef<HTMLDivElement>(null);

    // Search/Mention State
    const [searchMode, setSearchMode] = useState<SearchMode>('none');
    const [searchQuery, setSearchQuery] = useState('');
    const [searchResults, setSearchResults] = useState<any[]>([]);
    const [selectedSearchIndex, setSelectedSearchIndex] = useState(0);

    // Sessions
    const sessions = getChatSessions(currentBookId);
    let currentSessionId = getCurrentSessionId(currentBookId);

    // Ensure at least one session
    useEffect(() => {
        if (sessions.length === 0) {
            createSession(currentBookId, 'New Chat');
        } else if (!currentSessionId) {
            setCurrentSessionId(currentBookId, sessions[0].id);
        }
    }, [sessions.length, currentSessionId, currentBookId]);

    const messages = currentSessionId ? getMessages(currentBookId, currentSessionId) : [];

    // Tag Nav
    const { getTagTooltip, handleTagClick } = useTagNavigation({
        toc,
        annotations: getAnnotations(currentBookId),
        notes: getNotes(currentBookId),
        onNavigate,
        bookId: currentBookId,
        onSwitchBook: (id) => console.log('Switch book not implemented in demo', id),
        onOpenNote: (id) => console.log('Open note not implemented in demo', id)
    });

    const scrollToBottom = () => {
        // Use scrollTop on the parent container instead of scrollIntoView
        // to avoid affecting the main page scroll position
        const container = messagesEndRef.current?.parentElement;
        if (container) {
            container.scrollTop = container.scrollHeight;
        }
    };

    useEffect(() => {
        scrollToBottom();
    }, [messages]);

    // --- Actions ---

    const handleSendMessage = async () => {
        console.log("ChatView (Demo) handleSendMessage called", { inputValue, currentSessionId }); // DEBUG LOG
        if ((!inputValue.trim() && attachedImages.length === 0 && selectedSegments.length === 0) || !currentSessionId) return;

        const userMessage: Message = {
            id: crypto.randomUUID(),
            role: 'user',
            content: inputValue,
            // timestamp removed
            segments: selectedSegments,
            refs: {} // In real app, we parse refs from text
        };

        setInputValue('');
        setSelectedSegments([]);
        setAttachedImages([]);

        await addMessage(currentBookId, currentSessionId, userMessage);

        setIsTyping(true);

        // Call RAG API
        try {
            const baseUrl = import.meta.env.VITE_RAG_API_URL || 'http://localhost:8081';
            const apiUrl = baseUrl.endsWith('/') ? `${baseUrl}rag_chat` : `${baseUrl}/rag_chat`;
            console.log("Calling RAG API (Demo):", apiUrl); // DEBUG LOG

            // Prepare context (extract refs/segments if needed)
            const contextPayload = {
                segments: selectedSegments,
                refs: {} // Parse refs from inputValue if needed, for now empty
            };

            const response = await fetch(apiUrl, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'X-RAG-Token': import.meta.env.VITE_RAG_API_TOKEN || (window as any).ENV?.VITE_RAG_API_TOKEN || ''
                },
                body: JSON.stringify({
                    query: inputValue, // Use the captured input value
                    context: JSON.stringify(contextPayload)
                })
            });

            if (!response.ok) {
                throw new Error('Failed to fetch response');
            }

            const data = await response.json();
            console.log("RAG API Response (Demo):", data); // DEBUG LOG

            const aiMessage: Message = {
                id: crypto.randomUUID(),
                role: 'assistant',
                content: data.answer || "Sorry, I couldn't generate an answer.",
                // timestamp removed as per lint error
            };
            await addMessage(currentBookId, currentSessionId, aiMessage);

        } catch (error) {
            console.error("Chat API Error (Demo):", error);
            const errorMessage: Message = {
                id: crypto.randomUUID(),
                role: 'assistant',
                content: "I'm having trouble connecting to the knowledge base right now. Please try again later.",
                // timestamp removed
            };
            await addMessage(currentBookId, currentSessionId, errorMessage);
        } finally {
            setIsTyping(false);
        }
    };

    const handleSearchSelect = (item: any) => {
        // Append selected item to input
        let insertion = '';
        if (searchMode === 'chapter') insertion = `#${item.label} `;
        else if (searchMode === 'highlight') insertion = `@${(item.text || '').substring(0, 20)}... `;
        else if (searchMode === 'notes') insertion = `%${item.title} `;
        else if (searchMode === 'books') insertion = `&${item.title} `;

        // Replace the trigger char + query with insertion
        // This is a simplified regex replacement for demo
        const triggerChar = searchMode === 'chapter' ? '#' : searchMode === 'highlight' ? '@' : searchMode === 'notes' ? '%' : '&';
        const lastTriggerIndex = inputValue.lastIndexOf(triggerChar);
        if (lastTriggerIndex !== -1) {
            setInputValue(prev => prev.substring(0, lastTriggerIndex) + insertion);
        } else {
            setInputValue(prev => prev + insertion);
        }

        setSearchMode('none');
    };

    const handleInputChange = (val: string) => {
        setInputValue(val);

        // Detect Trigger
        const lastChar = val.slice(-1);
        const triggers = { '#': 'chapter', '@': 'highlight', '%': 'notes', '&': 'books' };

        if (Object.keys(triggers).includes(lastChar)) {
            setSearchMode(triggers[lastChar as keyof typeof triggers] as SearchMode);
            setSearchQuery('');
            return;
        }

        if (searchMode !== 'none') {
            // Updated query
            // find text after last trigger
            const triggerChar = searchMode === 'chapter' ? '#' : searchMode === 'highlight' ? '@' : searchMode === 'notes' ? '%' : '&';
            const lastTriggerIndex = val.lastIndexOf(triggerChar);
            if (lastTriggerIndex === -1) {
                setSearchMode('none');
            } else {
                setSearchQuery(val.substring(lastTriggerIndex + 1));
            }
        }
    };

    // Filter Results
    useEffect(() => {
        if (searchMode === 'none') {
            setSearchResults([]);
            return;
        }

        const q = searchQuery.toLowerCase();
        let results: any[] = [];

        if (searchMode === 'chapter') {
            // Flatten TOC helper
            const flatten = (items: TOCItem[]): TOCItem[] => {
                let res: TOCItem[] = [];
                items.forEach(i => { res.push(i); if (i.subitems) res = res.concat(flatten(i.subitems)); });
                return res;
            };
            results = flatten(toc).filter(c => c.label.toLowerCase().includes(q));
        } else if (searchMode === 'highlight') {
            results = getAnnotations(currentBookId).filter(a => (a.text || '').toLowerCase().includes(q));
        } else if (searchMode === 'notes') {
            results = getNotes(currentBookId).filter(n => (n.title || '').toLowerCase().includes(q));
        } else if (searchMode === 'books') {
            results = Object.keys(books).map(id => ({ id, title: `Book ${id}` })).filter(b => b.title.toLowerCase().includes(q));
        }

        setSearchResults(results.slice(0, 50));
        setSelectedSearchIndex(0);

    }, [searchMode, searchQuery, toc, currentBookId]);


    return (
        <div className="flex flex-col h-full overflow-hidden relative">
            {/* Session List */}
            <div className="px-4 pt-3 flex-shrink-0">
                <SessionList
                    sessions={sessions}
                    currentSessionId={currentSessionId}
                    onSelect={(id) => setCurrentSessionId(currentBookId, id)}
                    onNew={() => createSession(currentBookId, `Chat ${sessions.length + 1}`)}
                    onDeleteAll={() => sessions.forEach(s => deleteChatSession(currentBookId, s.id))}
                />
            </div>

            {/* Messages */}
            <div className="flex-1 overflow-y-auto px-4 py-2 space-y-4 scroll-smooth no-scrollbar">
                {messages.length === 0 ? (
                    <div className="flex flex-col items-center justify-center h-full text-center p-6 opacity-60">
                        <div className="w-16 h-16 bg-primary/10 rounded-full flex items-center justify-center mb-4">
                            <span className="text-2xl">👋</span>
                        </div>
                        <h3 className="text-lg font-medium mb-1">Detailed Chat</h3>
                        <p className="text-xs text-muted-foreground max-w-[250px]">
                            Ask questions about specific chapters, highlights, or your notes. Use @ or # to reference content.
                        </p>
                    </div>
                ) : (
                    messages.map(msg => (
                        <MessageBubble
                            key={msg.id}
                            message={msg}
                            onTagClick={handleTagClick}
                            getTooltip={getTagTooltip}
                        />
                    ))
                )}

                {isTyping && (
                    <div className="flex items-center gap-2 text-xs text-muted-foreground ml-2 animate-pulse">
                        <div className="w-2 h-2 bg-primary/40 rounded-full animate-bounce" style={{ animationDelay: '0ms' }} />
                        <div className="w-2 h-2 bg-primary/40 rounded-full animate-bounce" style={{ animationDelay: '150ms' }} />
                        <div className="w-2 h-2 bg-primary/40 rounded-full animate-bounce" style={{ animationDelay: '300ms' }} />
                    </div>
                )}
                <div ref={messagesEndRef} className="h-2" />
            </div>

            {/* Input */}
            <div className="flex-shrink-0 bg-background/80 backdrop-blur border-t border-white/5 relative z-10">
                {searchMode !== 'none' && (
                    <div className="absolute bottom-full left-0 right-0 p-2">
                        <MentionSearch
                            mode={searchMode}
                            query={searchQuery}
                            onQueryChange={setSearchQuery}
                            results={searchResults}
                            selectedIndex={selectedSearchIndex}
                            onSelect={handleSearchSelect}
                            onClose={() => setSearchMode('none')}
                            onKeyDown={(e) => {
                                if (e.key === 'ArrowDown') { e.preventDefault(); setSelectedSearchIndex(i => (i + 1) % searchResults.length); }
                                if (e.key === 'ArrowUp') { e.preventDefault(); setSelectedSearchIndex(i => (i - 1 + searchResults.length) % searchResults.length); }
                                if (e.key === 'Enter') { e.preventDefault(); handleSearchSelect(searchResults[selectedSearchIndex]); }
                                if (e.key === 'Escape') { setSearchMode('none'); }
                            }}
                        />
                    </div>
                )}

                <ChatInput
                    value={inputValue}
                    onChange={handleInputChange}
                    onSend={handleSendMessage}
                    onKeyDown={(e) => {
                        if (e.key === 'Enter' && !e.shiftKey && searchMode === 'none') {
                            e.preventDefault();
                            handleSendMessage();
                        }
                    }}
                    attachedImages={attachedImages}
                    selectedSegments={selectedSegments}
                    onRemoveImage={(i) => setAttachedImages(prev => prev.filter((_, idx) => idx !== i))}
                    onRemoveSegment={(i) => setSelectedSegments(prev => prev.filter((_, idx) => idx !== i))}
                    onDrop={(e) => { e.preventDefault(); /* Handle drop */ }}
                    onTagClick={handleTagClick}
                    getTooltip={getTagTooltip}
                />
            </div>
        </div>
    );
};
