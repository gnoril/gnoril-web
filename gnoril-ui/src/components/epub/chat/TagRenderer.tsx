import React from 'react';
import {
    Tooltip,
    TooltipContent,
    TooltipTrigger,
    TooltipProvider
} from "@/components/ui/tooltip";

interface TagRendererProps {
    content: string;
    refs?: Record<string, string>;
    onTagClick: (tag: string, refs?: Record<string, string>) => void;
    getTooltip: (tag: string, refs?: Record<string, string>) => React.ReactNode;
    className?: string;
}

export const TagRenderer: React.FC<TagRendererProps> = ({
    content,
    refs,
    onTagClick,
    getTooltip,
    className
}) => {
    // Split content by tags (@, #, %, &) or spaces
    // Regex explanation:
    // (?=[@#%&]) -> Lookahead for start of tag (split before it)
    // (?<=[^@#%&]\s) -> Lookbehind for space after non-tag (split after word end)
    // This isn't perfect but matches logical separation.
    // simpler approach used in legacy code: split by whitespace mostly.

    // We'll use a robust split that preserves delimiters to identify tags,
    // but we explicitly EXCLUDE \u00A0 (non-breaking space) from the split delimiter
    // so that multi-word tags (connected by \u00A0) remain as single tokens.
    const parts = content.split(/([ \t\n\r]+)/);

    return (
        <span className={className}>
            {/* Split by standard whitespace. Note: \u00A0 (NBSP) is NOT standard whitespace in this regex context, so it keeps multi-word tags together. */}
            {parts.map((part, i) => {
                // Check if part is a tag. 
                // We assume any token starting with a marker is a tag (since we preserved NBSP).
                const isTag = part.length > 1 && ['@', '#', '%', '&'].includes(part.charAt(0));

                if (isTag) {
                    // High contrast / Inverse style // using !important to override any transparent text issues
                    const typeClass = '!bg-zinc-900 !text-white dark:!bg-zinc-100 dark:!text-zinc-900 font-semibold rounded px-1.5 py-0.5 mx-0.5 shadow-sm hover:opacity-90 cursor-pointer align-baseline inline-block whitespace-nowrap';

                    return (
                        <TooltipProvider key={i}>
                            <Tooltip delayDuration={300}>
                                <TooltipTrigger asChild>
                                    <span
                                        className={`inline-block rounded-sm px-1 mx-0.5 text-xs cursor-pointer hover:underline align-middle pointer-events-auto ${typeClass}`}
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            onTagClick(part, refs);
                                        }}
                                    >
                                        {part}
                                    </span>
                                </TooltipTrigger>
                                <TooltipContent className="bg-background text-foreground border border-border max-w-sm p-3 z-50">
                                    <div className="text-sm leading-relaxed whitespace-pre-wrap">
                                        {getTooltip(part, refs)}
                                    </div>
                                </TooltipContent>
                            </Tooltip>
                        </TooltipProvider>
                    );
                }

                return <span key={i}>{part}</span>;
            })}
        </span>
    );
};
