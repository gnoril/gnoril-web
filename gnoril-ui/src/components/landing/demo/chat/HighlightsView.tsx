
import React from 'react';
import { useBookStore } from '@/stores';
import type { TOCItem } from '@/types';
import { FiTrash2 } from 'react-icons/fi';
import { Button } from "@/components/ui/button";

interface HighlightsViewProps {
    onNavigate: (href: string) => void;
    currentBookId: string;
    toc: TOCItem[];
}

export const HighlightsView: React.FC<HighlightsViewProps> = ({ onNavigate, currentBookId, toc }) => {
    const { getAnnotations, deleteAnnotation } = useBookStore();
    const annotations = getAnnotations(currentBookId);

    // Sort by type (highlight first) then maybe chapter? 
    // Simply mapping for now.

    const getChapterName = (cfi: string) => {
        // Mock implementation since we don't have epubjs cfi logic here directly to compare.
        // In real app we compare spines.
        // We can just try to find if cfi matches a chapter href start if possible?
        // Unlikely to work without ranges.
        // We'll just return 'Unknown Chapter' or skip.
        return null;
    };

    return (
        <div className="flex flex-col h-full">
            <div className="p-3 border-b border-border">
                <h3 className="text-sm font-medium">Highlights & Annotations</h3>
            </div>
            <div className="flex-1 overflow-y-auto p-2 space-y-3">
                {annotations.length === 0 ? (
                    <div className="text-center text-muted-foreground text-xs py-10">
                        No highlights yet. Select text to highlight.
                    </div>
                ) : (
                    annotations.map((ann, idx) => (
                        <div key={idx} className="group relative bg-muted/30 p-3 rounded-lg border border-border hover:bg-muted/50 transition-colors">
                            <div className="flex items-start gap-2">
                                <div
                                    className="w-1 h-full min-h-[1.5rem] rounded-full shrink-0 mt-0.5"
                                    style={{ backgroundColor: ann.color }}
                                />
                                <div className="flex-1 min-w-0" onClick={() => onNavigate(ann.cfiRange)}>
                                    <blockquote className="text-xs text-foreground/90 italic mb-1.5 cursor-pointer line-clamp-4">
                                        "{ann.text}"
                                    </blockquote>
                                    {ann.note && (
                                        <div className="text-xs text-muted-foreground bg-background/50 p-1.5 rounded border border-border/50">
                                            <span className="font-medium text-[10px] uppercase opacity-70 block mb-0.5">Note</span>
                                            {ann.note}
                                        </div>
                                    )}
                                    <div className="mt-1.5 flex items-center justify-between">
                                        {ann.chapter && (
                                            <span className="text-[10px] text-muted-foreground font-mono truncate max-w-[150px]">
                                                {ann.chapter}
                                            </span>
                                        )}
                                    </div>
                                </div>
                                <Button
                                    variant="ghost"
                                    size="icon"
                                    className="absolute top-2 right-2 h-6 w-6 opacity-0 group-hover:opacity-100 transition-opacity hover:text-destructive"
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        deleteAnnotation(currentBookId, ann.cfiRange);
                                    }}
                                >
                                    <FiTrash2 size={12} />
                                </Button>
                            </div>
                        </div>
                    ))
                )}
            </div>
        </div>
    );
};
