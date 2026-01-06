import React, { useMemo } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import {
    Tooltip,
    TooltipContent,
    TooltipTrigger,
    TooltipProvider
} from "@/components/ui/tooltip";

interface MarkdownRendererProps {
    content: string;
    refs?: Record<string, string>;
    onTagClick: (tag: string, refs?: Record<string, string>) => void;
    getTooltip: (tag: string, refs?: Record<string, string>) => React.ReactNode;
    className?: string;
}

export const MarkdownRenderer: React.FC<MarkdownRendererProps> = ({
    content,
    refs,
    onTagClick,
    getTooltip,
    className
}) => {

    // Pre-process content to turn potential tag-like strings into links
    // We look for patterns starting with @, #, %, & followed by non-whitespace characters
    // We wrap them in a markdown link: [tag_text](tag:tag_text)
    const processedContent = useMemo(() => {
        // Regex looks for:
        // 1. Start of string or whitespace or punctuation boundary ((?:^|\s))
        // 2. The Tag char ([@#%&])
        // 3. The Tag content (non-whitespace)
        // Note: We need to be careful not to break existing markdown links if they exist, but assuming raw text input

        // This simple regex matches a space/start, then the tag char, then typical tag chars until a space/punctuation
        // It's a heuristic.
        // Actually, matching "non-whitespace" is easiest.

        return content.replace(/(^|[\s])([@#%&][\w\d\-\._]+)/g, (_, prefix, tag) => {
            return `${prefix}[${tag}](tag:${tag})`;
        });
    }, [content]);

    return (
        <div className={className}>
            <ReactMarkdown
                remarkPlugins={[remarkGfm, remarkMath]}
                components={{
                    a: ({ href, children, ...props }) => {
                        if (href?.startsWith('tag:')) {
                            const tagText = children ? String(children) : ''; // Should be the tag text itself
                            //const rawTag = tagText; 

                            const typeClass = '!bg-zinc-900 !text-white dark:!bg-zinc-100 dark:!text-zinc-900 font-semibold rounded px-1.5 py-0.5 mx-0.5 shadow-sm hover:opacity-90 cursor-pointer align-baseline inline-block whitespace-nowrap no-underline';

                            return (
                                <TooltipProvider>
                                    <Tooltip delayDuration={300}>
                                        <TooltipTrigger asChild>
                                            <span
                                                className={`inline-block rounded-sm px-1 mx-0.5 text-xs cursor-pointer hover:underline align-middle pointer-events-auto ${typeClass}`}
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    onTagClick(tagText, refs);
                                                }}
                                            >
                                                {tagText}
                                            </span>
                                        </TooltipTrigger>
                                        <TooltipContent className="bg-background text-foreground border border-border max-w-sm p-3 z-50">
                                            <div className="text-sm leading-relaxed whitespace-pre-wrap">
                                                {getTooltip(tagText, refs)}
                                            </div>
                                        </TooltipContent>
                                    </Tooltip>
                                </TooltipProvider>
                            );
                        }

                        // Default link style
                        return (
                            <a
                                href={href}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-primary underline hover:opacity-80"
                                {...props}
                            >
                                {children}
                            </a>
                        );
                    },
                    p: ({ children }) => <p className="mb-1 last:mb-0 leading-relaxed">{children}</p>,
                    ul: ({ children }) => <ul className="list-disc pl-4 mb-1 -mt-1 space-y-0">{children}</ul>,
                    ol: ({ children }) => <ol className="list-decimal pl-4 mb-1 -mt-1 space-y-0">{children}</ol>,
                    li: ({ children }) => <li className="pl-1">{children}</li>,
                    h1: ({ children }) => <h1 className="text-lg font-bold mt-3 mb-2">{children}</h1>,
                    h2: ({ children }) => <h2 className="text-base font-bold mt-2 mb-1">{children}</h2>,
                    h3: ({ children }) => <h3 className="text-sm font-bold mt-2 mb-1">{children}</h3>,
                    code: ({ children }) => {
                        return (
                            <code className="bg-muted/50 px-1.5 py-0.5 rounded text-xs font-mono">
                                {children}
                            </code>
                        );
                    },
                    pre: ({ children }) => <pre className="bg-muted/30 p-2 rounded-lg my-2 overflow-x-auto text-xs">{children}</pre>,
                    blockquote: ({ children }) => <blockquote className="border-l-2 border-primary/50 pl-3 italic opacity-80 my-2">{children}</blockquote>
                }}
            >
                {processedContent}
            </ReactMarkdown>
        </div>
    );
};
