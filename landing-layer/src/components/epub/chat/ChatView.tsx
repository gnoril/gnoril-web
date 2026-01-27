import React, { useState, useRef, useEffect } from 'react';
import type { Message, ChatSession, TOCItem, Annotation, Note, SearchMode, SelectedSegment } from '@/types';
import { useTagNavigation } from '@/hooks';
import { MessageBubble } from './MessageBubble';
import { ChatInput } from './ChatInput';
import { MentionSearch } from './MentionSearch';
import { SessionList } from './SessionList';
import { } from 'lucide-react';

interface ChatViewProps {
    messages: Message[];
    sessions: ChatSession[];
    currentSessionId: string | null;

    toc: TOCItem[];
    annotations: Annotation[];
    notes: Note[];
    availableBooks: Array<{ id: string; title: string; author?: string; coverImage?: string }>;
    bookId: string;

    onSendMessage: (text: string, images: string[], segments: SelectedSegment[], refs: Record<string, string>) => void;
    onSessionChange: (id: string) => void;
    onNewSession: () => void;
    onDeleteAllSessions: () => void;

    onNavigate: (ref: string) => void;
    onSwitchBook: (id: string, ctx?: any) => void;
    onOpenNote: (id: string) => void;

    initialSelectedSegments?: SelectedSegment[];
    isMinimal?: boolean;
    streamingMessageId?: string | null;
    onStreamComplete?: () => void;
    isProcessing?: boolean;
    disableInput?: boolean;
}


const flattenTOC = (items: TOCItem[]): TOCItem[] => {
    let result: TOCItem[] = [];
    items.forEach(item => {
        result.push(item);
        if (item.subitems) {
            result = result.concat(flattenTOC(item.subitems));
        }
    });
    return result;
};


export const ChatView: React.FC<ChatViewProps> = ({
    messages,

    sessions,
    currentSessionId,
    toc,
    annotations,
    notes,
    availableBooks,
    bookId,
    onSendMessage,
    onSessionChange,
    onNewSession,
    onDeleteAllSessions,
    onNavigate,
    onSwitchBook,
    onOpenNote,
    initialSelectedSegments = [],
    isMinimal = false,
    streamingMessageId,
    onStreamComplete,
    isProcessing = false,
    disableInput = false
}) => {
    // Input State
    const [inputValue, setInputValue] = useState('');
    const [attachedImages, setAttachedImages] = useState<string[]>([]);
    const [selectedSegments, setSelectedSegments] = useState<SelectedSegment[]>(initialSelectedSegments);

    // Update segments if props change (e.g. from context menu)
    useEffect(() => {
        if (initialSelectedSegments.length > 0) {
            setSelectedSegments(prev => [...prev, ...initialSelectedSegments]);
        }
    }, [initialSelectedSegments]);

    // Search State
    const [searchMode, setSearchMode] = useState<SearchMode>('none');
    const [searchQuery, setSearchQuery] = useState('');
    const [searchResults, setSearchResults] = useState<any[]>([]);
    const [searchIndex, setSearchIndex] = useState(0);
    // const [pendingBookContext, setPendingBookContext] = useState<string | null>(null);

    // Refs for tag construction
    const [pendingRefs, setPendingRefs] = useState<Record<string, string>>({});

    const messagesEndRef = useRef<HTMLDivElement>(null);

    // Navigation Hook
    const { handleTagClick, getTagTooltip } = useTagNavigation({
        toc,
        annotations,
        notes,
        onNavigate,
        onSwitchBook,
        onOpenNote,
        bookId
    });

    // Auto-scroll to bottom
    const scrollToBottom = () => {
        // Use scrollTop instead of scrollIntoView to avoid affecting main page scroll
        const container = messagesEndRef.current?.parentElement;
        if (container) {
            container.scrollTop = container.scrollHeight;
        }
    };

    useEffect(() => {
        if (!isMinimal) {
            scrollToBottom();
        }
    }, [messages, isMinimal, isProcessing]);

    // ============ Handlers ============

    const handleSend = () => {
        if ((!inputValue.trim() && attachedImages.length === 0 && selectedSegments.length === 0)) return;

        // Pass pendingRefs along via a temporary hack? 
        // Actually onSendMessage just takes text. The parent needs to access refs.
        // We'll append refs to the text or pass them separately?
        // Ideally onSendMessage signature should support refs.
        // For now, we will EMBED refs in the text or rely on parent to not need them?
        // Wait, ChatSidebar logic attached `refs` to the message object created.
        // So onSendMessage should accept `refs`.
        // I will update interface.

        // Actually, let's keep it simple: We embed the refs into the text? No.
        // The `Message` object needs `refs`.
        // I'll assume onSendMessage logic in ChatSidebar will handle message creation.
        // But it needs the `pendingRefs` state from HERE.
        // I'll update `onSendMessage` signature in Props to accept refs.

        // Temporarily, I will just call onSendMessage. 
        // NOTE: The original code passed `pendingRefs` to `addMessage`.
        // I will modify `onSendMessage` in ChatViewProps to `(text, images, segments, refs)`.

        onSendMessage(inputValue, attachedImages, selectedSegments, pendingRefs);

        setInputValue('');
        setAttachedImages([]);
        setSelectedSegments([]);
        setPendingRefs({});
    };

    const handleInputChange = (val: string) => {
        setInputValue(val);

        // Detect Search Mode Trigger
        const lastChar = val.slice(-1);
        if (lastChar === '#') {
            setSearchMode('chapter');
            setSearchQuery('');
            setSearchIndex(0);
        } else if (lastChar === '@') {
            setSearchMode('highlight');
            setSearchQuery('');
            setSearchIndex(0);
        } else if (lastChar === '%') {
            setSearchMode('notes');
            setSearchQuery('');
            setSearchIndex(0);
        }
    };

    // Filter Search Results
    useEffect(() => {
        if (searchMode === 'none') {
            if (searchResults.length > 0) {
                setSearchResults([]);
            }
            return;
        }

        const lowerQuery = searchQuery.toLowerCase();
        let results: any[] = [];

        if (searchMode === 'chapter') {
            results = flattenTOC(toc).filter(c => c.label.toLowerCase().includes(lowerQuery));
        } else if (searchMode === 'highlight') {
            results = annotations.filter(a => a.text?.toLowerCase().includes(lowerQuery));
        } else if (searchMode === 'notes') {
            results = notes.filter(n => n.title.toLowerCase().includes(lowerQuery));
        }

        setSearchResults(results.slice(0, 50));
        setSearchIndex(0);
    }, [searchMode, searchQuery, toc, annotations, notes, availableBooks]);

    const handleSearchSelect = (item: any) => {
        let tagText = '';
        let refValue = '';
        // Sanitize helper: Trim and replace all whitespace sequences (newlines, tabs, spaces) with single NBSP
        const sanitizeForTag = (str: string) => str.trim().replace(/\s+/g, '\u00A0');

        if (searchMode === 'chapter') {
            // Use explicit unicode escape for NBSP to avoid file encoding issues
            tagText = `#${sanitizeForTag(item.label || '')}`;
            refValue = item.href;
        } else if (searchMode === 'highlight') {
            const rawText = (item.text || '').substring(0, 15);
            tagText = `@${sanitizeForTag(rawText)}${item.text?.length > 15 ? '...' : ''}`;
            refValue = item.cfiRange;
        } else if (searchMode === 'notes') {
            tagText = `%${sanitizeForTag(item.title || 'Note')}`;
            refValue = item.id;
        }

        // Remove trigger char and add tag
        const newValue = inputValue.slice(0, -1) + tagText + ' ';
        setInputValue(newValue);

        // Store Ref
        setPendingRefs(prev => ({
            ...prev,
            [tagText]: refValue
        }));

        setSearchMode('none');
    };

    return (

        <div className={`flex flex-col overflow-hidden ${isMinimal ? 'h-auto' : 'h-full'}`}>
            {/* Messages Area - Hidden in minimal mode */}
            {!isMinimal && (
                <div className="flex-1 overflow-y-auto p-4 scrollbar-none">
                    <style>{`.scrollbar-none::-webkit-scrollbar { display: none; }`}</style>

                    {messages.length === 0 ? (
                        <div className="h-full flex flex-col items-center justify-center text-foreground/30 text-center p-8 space-y-4">
                            <div className="w-16 h-16 rounded-2xl bg-white/5 flex items-center justify-center mb-2">
                                <img src="/d.png" alt="Gnoril Logo" className="w-12 h-12 rounded-full opacity-50 grayscale" />
                            </div>
                            <div>
                                <p className="text-sm font-medium text-foreground/50">Start a conversation</p>
                                <p className="text-xs text-foreground/30 mt-1 max-w-[200px]">
                                    Ask questions about the book, or use tags like #Chapter1 or @Highlight to reference content.
                                </p>
                            </div>
                        </div>
                    ) : (
                        messages.map((msg) => {
                            const isStreaming = msg.id === streamingMessageId;

                            return (
                                <MessageBubble
                                    key={msg.id}
                                    message={msg}
                                    onTagClick={handleTagClick}
                                    getTooltip={getTagTooltip}
                                    isStreaming={isStreaming}
                                    onStreamComplete={onStreamComplete}
                                />
                            );
                        })
                    )}

                    {isProcessing && (
                        <div className="flex flex-col items-start mb-4">
                            <div className="bg-white/5 text-foreground rounded-2xl rounded-tl-sm px-4 py-3 shadow-sm flex items-center gap-1.5">
                                <span className="w-1.5 h-1.5 bg-primary/50 rounded-full animate-bounce" style={{ animationDelay: '0ms' }} />
                                <span className="w-1.5 h-1.5 bg-primary/50 rounded-full animate-bounce" style={{ animationDelay: '150ms' }} />
                                <span className="w-1.5 h-1.5 bg-primary/50 rounded-full animate-bounce" style={{ animationDelay: '300ms' }} />
                            </div>
                        </div>
                    )}

                    <div ref={messagesEndRef} />
                </div>
            )}

            {/* Input & Sessions Area */}
            <div className="p-4 bg-transparent shrink-0 relative z-20">
                {!isMinimal && (
                    <SessionList
                        sessions={sessions}
                        currentSessionId={currentSessionId}
                        onSelect={onSessionChange}
                        onNew={onNewSession}
                        onDeleteAll={onDeleteAllSessions}
                    />
                )}

                {searchMode !== 'none' ? (
                    <MentionSearch
                        mode={searchMode}
                        query={searchQuery}
                        onQueryChange={setSearchQuery}
                        results={searchResults}
                        selectedIndex={searchIndex}
                        onSelect={handleSearchSelect}
                        onClose={() => setSearchMode('none')}
                        onKeyDown={(e) => {
                            if (e.key === 'ArrowUp') { e.preventDefault(); setSearchIndex(i => Math.max(0, i - 1)); }
                            else if (e.key === 'ArrowDown') { e.preventDefault(); setSearchIndex(i => Math.min(searchResults.length - 1, i + 1)); }
                            else if (e.key === 'Enter') { e.preventDefault(); if (searchResults[searchIndex]) handleSearchSelect(searchResults[searchIndex]); }
                            else if (e.key === 'Escape') { setSearchMode('none'); }
                        }}
                    />
                ) : (
                    <ChatInput
                        value={inputValue}
                        refs={pendingRefs}
                        onChange={handleInputChange}
                        onSend={handleSend}
                        onKeyDown={(e) => {
                            if (e.key === 'Enter' && !e.shiftKey) {
                                e.preventDefault();
                                handleSend();
                            }
                        }}
                        attachedImages={attachedImages}
                        selectedSegments={selectedSegments}
                        onRemoveImage={(i) => setAttachedImages(prev => prev.filter((_, idx) => idx !== i))}
                        onRemoveSegment={(i) => setSelectedSegments(prev => prev.filter((_, idx) => idx !== i))}
                        onDrop={(e) => {
                            // Handle Drop (Simplified)
                            e.preventDefault();
                            // logic to read files... omitted for brevity in this step
                        }}
                        onTagClick={handleTagClick}
                        getTooltip={getTagTooltip}
                        disabled={disableInput}
                    />
                )}
            </div>
        </div>
    );

};
