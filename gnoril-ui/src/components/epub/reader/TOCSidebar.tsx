import React, { useState } from 'react';
import { FiChevronRight, FiChevronDown, FiBook, FiCheckCircle } from 'react-icons/fi';
// import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";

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
                    w-full flex items-center gap-1 px-3 py-1.5 text-xs transition-colors border-l-2
                    ${isCurrent
                        ? 'bg-zinc-100 border-zinc-500 text-zinc-900 font-medium'
                        : 'border-transparent hover:bg-zinc-50 text-zinc-600 hover:text-zinc-900'
                    }
                `}
                style={{ paddingLeft: `${depth * 0.5 + 0.5}rem` }}
            >
                {hasSubitems ? (
                    <Button
                        variant="ghost"
                        size="icon"
                        className="h-4 w-4 p-0 hover:bg-zinc-200 text-zinc-500"
                        onClick={(e) => { e.stopPropagation(); setIsExpanded(!isExpanded); }}
                    >
                        {isExpanded ? <FiChevronDown size={12} /> : <FiChevronRight size={12} />}
                    </Button>
                ) : (
                    <span className="w-4" /> // Spacer
                )}

                <button
                    onClick={() => onNavigate(item.href)}
                    className="flex-1 text-left flex items-center gap-2 truncate min-w-0"
                >
                    <div className="flex-shrink-0">
                        {isFinished ? (
                            <FiCheckCircle className="text-emerald-500" size={12} />
                        ) : (
                            <FiBook size={12} className={isCurrent ? "text-zinc-900" : "opacity-50 text-zinc-400"} />
                        )}
                    </div>
                    <span className="truncate">{item.label}</span>
                </button>
            </div>

            {hasSubitems && isExpanded && (
                <div className="border-l border-zinc-100 ml-4 transition-all">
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
        <>
            {/* Backdrop */}
            <div
                className={`absolute inset-0 bg-black/50 backdrop-blur-sm z-[150] transition-opacity duration-300 ${isOpen ? 'opacity-100' : 'opacity-0 pointer-events-none'}`}
                onClick={onToggle}
            />
            {/* Slide-over Panel */}
            <div
                className={`absolute left-0 top-0 bottom-0 w-[85%] max-w-[300px] bg-white border-r border-zinc-200 z-[150] transition-transform duration-300 transform ${isOpen ? 'translate-x-0' : '-translate-x-full'}`}
            >
                <div className="h-full flex flex-col">
                    <div className="p-4 border-b border-zinc-100 flex justify-between items-center">
                        <div className="flex items-center gap-2">
                            <FiBook className="text-zinc-500" size={16} />
                            <h2 className="text-sm font-semibold text-zinc-900">Contents</h2>
                        </div>
                        <button onClick={onToggle} className="text-zinc-500 hover:text-zinc-900">
                            ✕
                        </button>
                    </div>
                    <div className="flex-1 overflow-y-auto p-0">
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
                                <div className="p-4 text-xs text-zinc-400 text-center">
                                    No table of contents available.
                                </div>
                            )}
                        </div>
                    </div>
                </div>
            </div>
        </>
    );
};
