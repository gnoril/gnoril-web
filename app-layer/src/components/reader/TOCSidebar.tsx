import React, { useState } from 'react';
import { FiChevronRight, FiChevronDown, FiBook, FiCheckCircle } from 'react-icons/fi';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { ScrollArea } from "@/components/ui/scroll-area";
import type { TOCItem } from '@/types';

interface TOCSidebarProps {
    toc: TOCItem[];
    isOpen: boolean;
    currentSpineIndex: number;
    getSpineIndexByHref: (href: string) => number;
    onNavigate: (href: string) => void;
    onToggle: () => void;
}

const TOCItemView: React.FC<{
    item: TOCItem;
    depth: number;
    currentSpineIndex: number;
    getSpineIndexByHref: (href: string) => number;
    onNavigate: (href: string) => void;
}> = ({ item, depth, currentSpineIndex, getSpineIndexByHref, onNavigate }) => {
    const [isExpanded, setIsExpanded] = useState(false);
    const hasSubitems = item.subitems && item.subitems.length > 0;

    // Check if item or any of its children is active/current to auto-expand
    const itemSpineIndex = getSpineIndexByHref(item.href);
    const isFinished = currentSpineIndex > itemSpineIndex;
    const isCurrent = currentSpineIndex === itemSpineIndex;

    return (
        <div className="w-full">
            <div
                className={`
                    w-full flex items-center gap-1 py-1.5 text-sm transition-colors
                    ${isCurrent
                        ? 'bg-white/10 text-foreground font-medium'
                        : isFinished
                            ? 'text-foreground/40 hover:text-foreground/60'
                            : 'text-foreground/70 hover:text-foreground hover:bg-white/5'
                    }
                `}
                style={{ paddingLeft: `${depth * 12 + 16}px` }}
            >
                {hasSubitems ? (
                    <button
                        className="h-5 w-5 flex items-center justify-center hover:bg-white/10 rounded text-foreground/60"
                        onClick={(e) => { e.stopPropagation(); setIsExpanded(!isExpanded); }}
                    >
                        {isExpanded ? <FiChevronDown size={12} /> : <FiChevronRight size={12} />}
                    </button>
                ) : (
                    <span className="w-5" />
                )}

                <button
                    onClick={() => onNavigate(item.href)}
                    className="flex-1 text-left truncate min-w-0"
                >
                    {item.label}
                </button>

                {isFinished && <FiCheckCircle className="text-green-400/60 mr-2" size={12} />}
            </div>

            {hasSubitems && isExpanded && (
                <div>
                    {item.subitems!.map((sub) => (
                        <TOCItemView
                            key={sub.id}
                            item={sub}
                            depth={depth + 1}
                            currentSpineIndex={currentSpineIndex}
                            getSpineIndexByHref={getSpineIndexByHref}
                            onNavigate={onNavigate}
                        />
                    ))}
                </div>
            )}
        </div>
    );
};


export const TOCSidebar: React.FC<TOCSidebarProps> = ({
    toc,
    isOpen,
    onToggle,
    onNavigate,
    currentSpineIndex,
    getSpineIndexByHref
}) => {
    return (
        <Sheet open={isOpen} onOpenChange={onToggle}>
            <SheetContent side="left" className="p-0 w-80 bg-background border-r border-white/10 text-foreground shadow-2xl">
                <SheetHeader className="p-4 border-b border-white/10">
                    <SheetTitle className="flex items-center gap-2 text-foreground/90">
                        <FiBook className="text-foreground/80" />
                        Contents
                    </SheetTitle>
                </SheetHeader>
                <ScrollArea className="h-[calc(100vh-5rem)]">
                    <div className="py-2">
                        {toc.length > 0 ? (
                            toc.map((item) => (
                                <TOCItemView
                                    key={item.id}
                                    item={item}
                                    depth={0}
                                    currentSpineIndex={currentSpineIndex}
                                    getSpineIndexByHref={getSpineIndexByHref}
                                    onNavigate={onNavigate}
                                />
                            ))
                        ) : (
                            <div className="p-4 text-sm text-muted-foreground text-center">
                                No table of contents available.
                            </div>
                        )}
                    </div>
                </ScrollArea>
            </SheetContent>
        </Sheet>
    );
};
