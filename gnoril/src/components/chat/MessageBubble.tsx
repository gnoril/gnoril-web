import type { Message } from '@/types/chat';
import { TagRenderer } from './TagRenderer';
import { MarkdownRenderer } from './MarkdownRenderer';

interface MessageBubbleProps {
    message: Message;
    onTagClick: (tag: string, refs?: Record<string, string>) => void;
    getTooltip: (tag: string, refs?: Record<string, string>) => React.ReactNode;
}

export const MessageBubble: React.FC<MessageBubbleProps> = ({
    message,
    onTagClick,
    getTooltip
}) => {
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
                <div className="text-sm leading-relaxed break-words">
                    {isUser ? (
                        <TagRenderer
                            content={message.content}
                            refs={message.refs}
                            onTagClick={onTagClick}
                            getTooltip={getTooltip}
                        />
                    ) : (
                        <>
                            <MarkdownRenderer content={message.content} />
                            {message.isStreaming && (
                                <>
                                    <style>
                                        {`@keyframes slowBlink { 0%, 100% { opacity: 1; } 50% { opacity: 0; } }`}
                                    </style>
                                    <span
                                        className="inline-block w-2 h-4 bg-primary/70 ml-0.5 align-middle rounded-sm"
                                        style={{ animation: 'slowBlink 1.5s ease-in-out infinite' }}
                                    />
                                </>
                            )}

                            {/* References/Sources Section */}
                            {message.references && message.references.length > 0 && (
                                <div className="mt-4 pt-3 border-t border-white/5">
                                    <div className="text-[10px] uppercase tracking-wider opacity-50 mb-2 font-medium">Sources</div>
                                    <div className="flex flex-col gap-2">
                                        {message.references.map((ref, idx) => (
                                            <div
                                                key={ref.id || idx}
                                                className="bg-black/20 rounded p-2 text-xs border border-white/5 hover:bg-black/30 transition-colors cursor-pointer group"
                                                onClick={() => onTagClick(`#${ref.id}`, {})}
                                            >
                                                <div className="flex justify-between items-start">
                                                    <span className="font-medium text-primary/80 group-hover:text-primary transition-colors">
                                                        Reference {idx + 1}
                                                    </span>
                                                    {ref.score && (
                                                        <span className="text-[10px] opacity-40">
                                                            {(ref.score * 100).toFixed(0)}% relevant
                                                        </span>
                                                    )}
                                                </div>
                                                {ref.text && (
                                                    <div className="mt-1 opacity-70 italic line-clamp-2 text-[11px]">
                                                        "{ref.text}"
                                                    </div>
                                                )}
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            )}
                        </>
                    )}
                </div>
            </div>
        </div>
    );
};
