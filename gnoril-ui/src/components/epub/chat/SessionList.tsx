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

    // If we have no sessions, we still want to show the creation button (handled in main render)
    // if (sessions.length === 0) return null;

    if (showAllSessions) {
        return (
            <div className="bg-background/40 rounded-lg p-2 border border-border max-h-40 overflow-y-auto scrollbar-none mb-2">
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
                    {sessions.sort((a, b) => b.updatedAt - a.updatedAt).map(session => (
                        <button
                            key={session.id}
                            onClick={() => onSelect(session.id)}
                            className={`w-full text-left px-2 py-1.5 text-xs rounded truncate transition-colors ${session.id === currentSessionId
                                ? 'bg-zinc-100 text-zinc-900 dark:bg-zinc-800 dark:text-zinc-100 font-medium'
                                : 'text-zinc-500 dark:text-zinc-400 hover:bg-zinc-50 dark:hover:bg-zinc-800 hover:text-zinc-900 dark:hover:text-zinc-200'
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
        <div className="flex gap-2 overflow-hidden mb-2">
            {/* New Chat Button */}
            <button
                onClick={onNew}
                className="flex-shrink-0 px-3 py-1.5 text-xs bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900 rounded-lg border border-zinc-900 dark:border-zinc-100 hover:opacity-90 transition-opacity font-medium"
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
                            ? 'bg-zinc-100 text-zinc-900 dark:bg-zinc-800 dark:text-zinc-100 border border-zinc-200 dark:border-zinc-700 font-medium'
                            : 'bg-zinc-50 text-zinc-500 dark:bg-zinc-900/50 dark:text-zinc-400 border border-transparent hover:bg-zinc-100 dark:hover:bg-zinc-800 hover:text-zinc-900 dark:hover:text-zinc-200'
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
