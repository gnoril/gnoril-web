import React, { useState } from 'react';
import type { ChatSession } from '@/types/chat';

interface SessionListProps {
    sessions: ChatSession[];
    currentSessionId: string | null;
    onSelect: (id: string) => void;
    onNew: () => void;
    onDeleteAll: () => void;
}

export const SessionList: React.FC<SessionListProps> = ({
    sessions,
    currentSessionId,
    onSelect,
    onNew,
    onDeleteAll
}) => {
    const [showAllSessions, setShowAllSessions] = useState(false);

    if (sessions.length === 0) return null;

    if (showAllSessions) {
        return (
            <div className="bg-background/40 rounded-lg p-2 border border-border max-h-40 overflow-y-auto scrollbar-none mb-3">
                <style>{`.scrollbar-none::-webkit-scrollbar { display: none; }`}</style>
                <div className="flex justify-between items-center mb-2">
                    <span className="text-[10px] text-foreground/40 uppercase tracking-wider">All Sessions</span>
                    <button
                        onClick={() => setShowAllSessions(false)}
                        className="text-xs text-foreground/50 hover:text-foreground"
                    >
                        Close
                    </button>
                </div>
                <div className="space-y-1">
                    {sessions.sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()).map(session => (
                        <button
                            key={session.id}
                            onClick={() => onSelect(session.id)}
                            className={`w-full text-left px-2 py-1.5 text-xs rounded truncate transition-colors ${session.id === currentSessionId
                                ? 'bg-blue-500/20 text-blue-200'
                                : 'text-foreground/60 hover:bg-white/5 hover:text-foreground/90'
                                }`}
                        >
                            {session.title}
                        </button>
                    ))}
                </div>
                <div className="mt-3 pt-3 border-t border-white/5">
                    <button
                        onClick={() => {
                            if (window.confirm('Are you sure you want to clear all chat history? This cannot be undone.')) {
                                onDeleteAll();
                                onNew();
                            }
                        }}
                        className="w-full text-left px-2 py-1.5 text-xs rounded text-red-400 hover:bg-red-500/10 transition-colors"
                    >
                        Clear All Sessions
                    </button>
                </div>
            </div>
        );
    }

    return (
        <div className="flex gap-2 overflow-hidden mb-3">
            {/* New Chat Button */}
            <button
                onClick={onNew}
                className="flex-shrink-0 px-3 py-1.5 text-xs bg-blue-500/20 text-blue-200 rounded-lg border border-blue-500/30 hover:bg-blue-500/30 transition-colors"
            >
                + New
            </button>

            {/* Recent Sessions - only 2 */}
            {sessions
                .sort((a, b) => b.updatedAt - a.updatedAt)
                .slice(0, 2)
                .map(session => (
                    <button
                        key={session.id}
                        onClick={() => onSelect(session.id)}
                        className={`flex-shrink-0 px-3 py-1.5 text-xs rounded-lg overflow-hidden text-ellipsis whitespace-nowrap max-w-[100px] transition-colors ${session.id === currentSessionId
                            ? 'bg-white/10 text-foreground border border-white/20'
                            : 'bg-white/5 text-foreground/60 border border-white/5 hover:bg-white/10 hover:text-foreground/80'
                            }`}
                    >
                        {session.title.length > 15 ? session.title.substring(0, 15) + '...' : session.title}
                    </button>
                ))
            }

            {/* View More */}
            {sessions.length > 2 && (
                <button
                    onClick={() => setShowAllSessions(true)}
                    className="flex-shrink-0 px-2 py-1.5 text-xs text-foreground/40 hover:text-foreground/70 transition-colors"
                >
                    +{sessions.length - 2}
                </button>
            )}
        </div>
    );
};
