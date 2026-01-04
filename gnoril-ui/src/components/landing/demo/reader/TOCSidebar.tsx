
import React, { useState } from 'react';
import { FiChevronRight, FiChevronDown, FiBook, FiCheckCircle } from 'react-icons/fi';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Button } from "@/components/ui/button";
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
                    w-full flex items-center gap-1 px-4 py-2 text-sm transition-colors border-l-4
                    ${isCurrent
                        ? 'bg-white/10 border-white/60 text-foreground font-medium'
                        : 'border-transparent hover:bg-white/5 text-foreground/60 hover:text-foreground'
                    }
                `}
                style={{ paddingLeft: `${depth * 0.5 + 1}rem` }}
            >
                {hasSubitems ? (
                    <Button
                        variant="ghost"
                        size="icon"
                        className="h-6 w-6 p-0 hover:bg-white/10 text-foreground/80"
                        onClick={(e) => { e.stopPropagation(); setIsExpanded(!isExpanded); }}
                    >
                        {isExpanded ? <FiChevronDown size={14} /> : <FiChevronRight size={14} />}
                    </Button>
                ) : (
                    <span className="w-6" /> // Spacer
                )}

                <button
                    onClick={() => onNavigate(item.href)}
                    className="flex-1 text-left flex items-center gap-2 truncate min-w-0"
                >
                    <div className="flex-shrink-0">
                        {isFinished ? (
                            <FiCheckCircle className="text-green-400" size={14} />
                        ) : (
                            <FiBook size={14} className={isCurrent ? "text-foreground" : "opacity-50 text-foreground/60"} />
                        )}
                    </div>
                    <span className="truncate">{item.label}</span>
                </button>
            </div>

            {hasSubitems && isExpanded && (
                <div className="border-l border-white/10 ml-6 transition-all">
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
