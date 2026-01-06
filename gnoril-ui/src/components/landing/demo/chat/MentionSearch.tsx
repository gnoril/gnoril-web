
import React, { useRef, useEffect } from 'react';
import { X, BookOpen } from 'lucide-react';
import type { SearchMode } from '@/types/chat';
import type { TOCItem } from '@/types/book';
import type { Note } from '@/types/note';
import type { Annotation } from '@/types/annotation';

interface MentionSearchProps {
    mode: SearchMode;
    query: string;
    onQueryChange: (query: string) => void;
    results: (TOCItem | Note | Annotation | any)[];
    selectedIndex: number;
    onSelect: (item: any) => void;
    onClose: () => void;
    onKeyDown: (e: React.KeyboardEvent) => void;
}

export const MentionSearch: React.FC<MentionSearchProps> = ({
    mode,
    query,
    onQueryChange,
    results,
    selectedIndex,
    onSelect,
    onClose,
    onKeyDown
}) => {
    const inputRef = useRef<HTMLInputElement>(null);
    const listRef = useRef<HTMLDivElement>(null);

    // Auto-focus input
    useEffect(() => {
        if (inputRef.current) {
            inputRef.current.focus();
        }
    }, []);

    // Scroll selected item into view
    useEffect(() => {
        if (listRef.current && results.length > 0) {
            const selectedElement = listRef.current.children[selectedIndex] as HTMLElement;
            if (selectedElement) {
                selectedElement.scrollIntoView({ block: 'nearest' });
            }
        }
    }, [selectedIndex, results]);

    const getPlaceholder = () => {
        switch (mode) {
            case 'chapter': return "Search chapters...";
            case 'highlight': return "Search highlights...";
            case 'notes': return "Search notes...";
            case 'books': return "Search books...";
            case 'external_highlights': return "Search external highlights...";
            case 'external_notes': return "Search external notes...";
            case 'context_menu': return "Select action...";
            default: return "Search...";
        }
    };

    const renderItemContent = (item: any, _isSelected: boolean) => {
        if (mode === 'chapter') {
            return (item as TOCItem).label;
        }
        if (mode === 'notes' || mode === 'external_notes') {
            return (item as Note).title || 'Untitled';
        }
        if (mode === 'books') {
            return (item as any).label; // Assumes book object has label/title
        }
        if (mode === 'context_menu') {
            return (item as any).label;
        }
        // Highlights
        return (
            <div className="flex flex-col gap-0.5">
                <span className="truncate">{(item as Annotation).text}</span>
                {(item as Annotation).chapter && (
                    <span className="text-[10px] text-foreground/40 font-mono">
                        {(item as Annotation).chapter}
                    </span>
                )}
            </div>
        );
    };

    const renderPreview = () => {
        if (!results[selectedIndex]) return null;
        const item = results[selectedIndex];

        return (
            <div className="border-t border-border p-2 mt-1 animate-in fade-in duration-200">
                {mode === 'chapter' && (
                    <>
                        <div className="text-[10px] text-foreground/40 uppercase tracking-wider mb-1">Chapter</div>
                        <div className="text-xs text-foreground/80 leading-relaxed">
                            {(item as TOCItem).label}
                        </div>
                    </>
                )}
                {(mode === 'notes' || mode === 'external_notes') && (
                    <>
                        <div className="text-[10px] text-yellow-600 dark:text-yellow-300/80 mb-1">📝 Note</div>
                        <div className="text-xs text-foreground/80 leading-relaxed">
                            {(item as Note).title || 'Untitled'}
                        </div>
                    </>
                )}
                {mode === 'books' && (
                    <div className="flex gap-3">
                        {(item as any).coverImage ? (
                            <img
                                src={(item as any).coverImage}
                                alt="Cover"
                                className="w-10 h-14 object-cover rounded shadow border border-border shrink-0"
                            />
                        ) : (
                            <div className="w-10 h-14 bg-purple-500/20 rounded border border-border flex items-center justify-center shrink-0">
                                <BookOpen size={16} className="text-purple-600 dark:text-purple-300/50" />
                            </div>
                        )}
                        <div className="flex-1 min-w-0 flex flex-col justify-center">
                            <div className="text-[10px] text-purple-600 dark:text-purple-300/80 mb-0.5 uppercase tracking-wider">Book</div>
                            <div className="text-xs text-foreground/90 font-medium truncate leading-tight mb-0.5">
                                {(item as any).label}
                            </div>
                            {(item as any).author && (
                                <div className="text-[10px] text-foreground/50 truncate">
                                    by {(item as any).author}
                                </div>
                            )}
                        </div>
                    </div>
                )}
                {(mode === 'highlight' || mode === 'external_highlights') && (
                    <>
                        <div className="text-[10px] text-foreground/40 uppercase tracking-wider mb-1">Highlight</div>
                        <div className="text-xs text-foreground/80 leading-relaxed max-h-16 overflow-y-auto">
                            "{(item as Annotation).text}"
                        </div>
                    </>
                )}
            </div>
        );
    };

    return (
        <div className="bg-white dark:bg-background/60 dark:backdrop-blur-sm border border-zinc-200 dark:border-border rounded-xl p-1 animate-in fade-in zoom-in-95 duration-150 shadow-lg">
            {/* Search Header */}
            <div className="flex items-center gap-1 mb-1">
                <input
                    ref={inputRef}
                    type="text"
                    value={query}
                    onChange={(e) => onQueryChange(e.target.value)}
                    onKeyDown={onKeyDown}
                    placeholder={getPlaceholder()}
                    className="flex-1 bg-transparent text-foreground text-sm px-3 py-2 focus:outline-none placeholder:text-foreground/20"
                />
                <button
                    onClick={onClose}
                    className="p-1.5 text-foreground/40 hover:text-foreground/80 hover:bg-white/10 rounded-md transition-colors"
                    title="Close search"
                >
                    <X size={14} />
                </button>
            </div>

            {/* Results List */}
            <div
                ref={listRef}
                className="max-h-48 overflow-y-auto p-1 space-y-0.5 no-scrollbar scroll-smooth"
            >
                {results.length > 0 ? (
                    results.map((item, idx) => {
                        const isSelected = idx === selectedIndex;
                        let activeClass = '';
                        if (isSelected) {
                            switch (mode) {
                                case 'chapter':
                                    activeClass = 'bg-blue-500/20 !text-blue-800 dark:!text-blue-100';
                                    break;
                                case 'highlight':
                                case 'external_highlights':
                                    activeClass = 'bg-green-500/20 !text-green-800 dark:!text-green-100';
                                    break;
                                case 'notes':
                                case 'external_notes':
                                    activeClass = 'bg-yellow-500/20 !text-yellow-800 dark:!text-yellow-100';
                                    break;
                                case 'books':
                                case 'context_menu':
                                    activeClass = 'bg-purple-500/20 !text-purple-800 dark:!text-purple-100';
                                    break;
                                default:
                                    activeClass = 'bg-muted text-foreground';
                            }
                        } else {
                            activeClass = 'text-foreground/70 hover:bg-muted/50 hover:text-foreground';
                        }

                        return (
                            <button
                                key={idx}
                                className={`w-full text-left px-2 py-1.5 text-xs rounded-lg truncate transition-colors ${activeClass}`}
                                onClick={() => onSelect(item)}
                            >
                                {renderItemContent(item, isSelected)}
                            </button>
                        );
                    })
                ) : (
                    <div className="text-xs text-foreground/20 px-2 py-2 italic text-center">
                        No results
                    </div>
                )}
            </div>

            {/* Preview Panel */}
            {renderPreview()}
        </div>
    );
};
