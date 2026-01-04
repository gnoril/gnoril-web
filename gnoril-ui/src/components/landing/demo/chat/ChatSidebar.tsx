
import React from 'react';
import { useUIStore } from '@/stores';
import { ChatView } from './ChatView';
import { NotesView } from './NotesView';
import { HighlightsView } from './HighlightsView';
import { FiMessageSquare, FiBook, FiBookmark } from 'react-icons/fi';
import { Button } from "@/components/ui/button";
import type { TOCItem } from '@/types';

interface ChatSidebarProps {
    toc: TOCItem[];
    onNavigate: (href: string) => void;
    currentBookId: string;
    bookTitle: string;
}

export const ChatSidebar: React.FC<ChatSidebarProps> = ({ toc, onNavigate, currentBookId, bookTitle }) => {
    // Stores
    const { isChatSidebarOpen, viewMode, setViewMode } = useUIStore();

    // Resize logic removed - simplified for demo layout

    if (!isChatSidebarOpen) return null;

    return (
        <div
            className="h-full bg-white flex flex-col z-40 transition-none shadow-none"
            style={{ width: '100%' }} // ReaderLayout manages width container, we just fill it
        >
            {/* Resize Handle */}
            {/* Resize Handle Removed - Controlled by ReaderLayout now if needed, or if this is the content of the sidebar slot */}
            {/* Note: ReaderLayout provides a drag handle on the container usually */}

            {/* Header Tabs */}
            <div className="flex items-center gap-1 p-2 shrink-0 bg-white">
                <Button
                    variant={viewMode === 'chat' ? 'secondary' : 'ghost'}
                    size="sm"
                    className="flex-1 gap-2 text-xs font-medium"
                    onClick={() => setViewMode('chat')}
                >
                    <FiMessageSquare /> Chat
                </Button>
                <Button
                    variant={viewMode === 'notes' ? 'secondary' : 'ghost'}
                    size="sm"
                    className="flex-1 gap-2 text-xs font-medium"
                    onClick={() => setViewMode('notes')}
                >
                    <FiBook /> Notes
                </Button>
                <Button
                    variant={viewMode === 'highlights' ? 'secondary' : 'ghost'}
                    size="sm"
                    className="flex-1 gap-2 text-xs font-medium"
                    onClick={() => setViewMode('highlights')}
                >
                    <FiBookmark /> Highlights
                </Button>
            </div>

            {/* Content */}
            <div className="flex-1 overflow-hidden relative">
                {viewMode === 'chat' && (
                    <ChatView
                        toc={toc}
                        onNavigate={onNavigate}
                        currentBookId={currentBookId}
                        bookTitle={bookTitle}
                        onAddNote={() => {
                            // Switch to notes and add? 
                            setViewMode('notes');
                        }}
                    />
                )}
                {viewMode === 'notes' && (
                    <NotesView
                        toc={toc}
                        onNavigate={onNavigate}
                        currentBookId={currentBookId}
                    />
                )}
                {viewMode === 'highlights' && (
                    <HighlightsView
                        toc={toc}
                        onNavigate={onNavigate}
                        currentBookId={currentBookId}
                    />
                )}
            </div>
        </div>
    );
};
