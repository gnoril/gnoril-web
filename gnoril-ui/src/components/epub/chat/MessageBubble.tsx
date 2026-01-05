import type { Message } from '@/types/chat'; // Assuming types moved to @/types/chat
import React, { useState, useEffect, useRef } from 'react';
import { TagRenderer } from './TagRenderer';
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { BookOpen } from "lucide-react";

interface MessageBubbleProps {
    message: Message;
    onTagClick: (tag: string, refs?: Record<string, string>) => void;
    getTooltip: (tag: string, refs?: Record<string, string>) => React.ReactNode;
    isStreaming?: boolean;
    onStreamComplete?: () => void;
}

// Hook to simulate streaming text
const useStreamingText = (text: string, enabled: boolean, onComplete?: () => void, speed: number = 20) => {
    const [displayedText, setDisplayedText] = useState(enabled ? '' : text);
    const [isComplete, setIsComplete] = useState(!enabled);
    const index = useRef(0);

    // Initial setup
    useEffect(() => {
        if (!enabled) {
            setDisplayedText(text);
            setIsComplete(true);
            return;
        }

        // Only reset if we are starting a fresh stream for non-empty text
        if (enabled && index.current === 0 && text.length > 0 && displayedText === '') {
            setDisplayedText('');
            setIsComplete(false);
        }
    }, [enabled]); // limited deps to prevent reset on text update if already streaming?

    // Streaming loop
    useEffect(() => {
        if (!enabled || isComplete) return;

        const interval = setInterval(() => {
            if (index.current < text.length) {
                // Determine step size for responsiveness
                const step = 3;
                const nextIndex = Math.min(index.current + step, text.length);
                setDisplayedText(text.substring(0, nextIndex));
                index.current = nextIndex;
            } else {
                setIsComplete(true);
                clearInterval(interval);
                onComplete?.();
            }
        }, speed);

        return () => clearInterval(interval);
    }, [enabled, text, speed, isComplete, onComplete]);

    // If text changes abruptly (e.g. error message replacement), update immediately if not streaming
    useEffect(() => {
        if (!enabled) {
            setDisplayedText(text);
        }
    }, [text, enabled]);

    return { displayedText, isComplete };
};

export const MessageBubble: React.FC<MessageBubbleProps> = ({
    message,
    onTagClick,
    getTooltip,
    isStreaming = false,
    onStreamComplete
}) => {
    const { displayedText, isComplete } = useStreamingText(message.content, isStreaming, onStreamComplete);
    const isUser = message.role === 'user';

    return (
        <div className={`flex flex-col ${isUser ? 'items-end' : 'items-start'} mb-4`}>
            <div
                className={`max-w-[85%] rounded-2xl px-4 py-3 shadow-sm ${isUser
                    ? 'bg-primary/10 text-foreground rounded-tr-sm'
                    : 'bg-white/5 text-foreground rounded-tl-sm'
                    }`}
            >
                {/* Attached Segments */}
                {message.segments && message.segments.length > 0 && (
                    <div className="flex flex-wrap gap-2 mb-2">
                        {message.segments.map((segment, index) => (
                            <div
                                key={index}
                                className="bg-background/40 backdrop-blur-sm rounded px-2 py-1 text-xs border border-white/5 flex items-center gap-1 max-w-full"
                            >
                                <span className="italic opacity-70 line-clamp-2 border-l-2 border-primary/50 pl-1">
                                    "{segment.text}"
                                </span>
                            </div>
                        ))}
                    </div>
                )}

                {/* Message Content */}
                <div className="text-sm leading-relaxed break-words whitespace-pre-wrap">
                    <TagRenderer
                        content={displayedText}
                        refs={message.refs}
                        onTagClick={onTagClick}
                        getTooltip={getTooltip}
                    />
                    {!isComplete && (
                        <span className="inline-block w-1.5 h-3 ml-0.5 align-middle bg-primary animate-pulse" />
                    )}
                </div>

                {/* Sources - Hidden for now */}
                {/* {message.sources && message.sources.length > 0 && (
                    <div className="mt-3 pt-2 border-t border-white/10 flex flex-wrap gap-2 items-center">
                        <span className="text-[10px] uppercase tracking-wider opacity-50 font-medium select-none">Sources</span>
                        {message.sources.map((source, i) => (
                            <Tooltip key={i} delayDuration={0}>
                                <TooltipTrigger asChild>
                                    <button className="flex items-center gap-1.5 px-2 py-1 bg-white/5 hover:bg-white/10 rounded text-xs transition-colors cursor-help group text-left">
                                        <BookOpen size={10} className="opacity-50 group-hover:opacity-100" />
                                        <span>Source {i + 1}</span>
                                    </button>
                                </TooltipTrigger>
                                <TooltipContent side="top" align="start" className="max-w-[300px] p-3 bg-zinc-900 border border-white/10 text-zinc-200 shadow-xl z-50">
                                    <div className="space-y-1">
                                        <p className="font-medium text-[10px] uppercase tracking-wider opacity-50">Content</p>
                                        <p className="text-xs leading-relaxed opacity-90 line-clamp-[10]">{source.text}</p>
                                        {source.score !== undefined && (
                                            <div className="pt-2 mt-2 border-t border-white/10 flex justify-between text-[10px] opacity-50">
                                                <span>Score: {source.score.toFixed(4)}</span>
                                                {source.fusion_score && <span>Fusion: {source.fusion_score.toFixed(4)}</span>}
                                            </div>
                                        )}
                                    </div>
                                </TooltipContent>
                            </Tooltip>
                        ))}
                    </div>
                )} */}
            </div>
        </div>
    );
};
