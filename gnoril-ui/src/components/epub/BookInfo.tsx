import React from 'react';
// import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Separator } from "@/components/ui/separator";
import { Label } from "@/components/ui/label";

export interface BookMetadata {
    title?: string;
    creator?: string;
    description?: string;
    pubdate?: string;
    publisher?: string;
    identifier?: string;
    language?: string;
    rights?: string;
    subject?: string[] | string;
    [key: string]: any;
}

interface BookInfoProps {
    metadata: BookMetadata | null;
    coverUrl: string | null;
    isOpen: boolean;
    onOpenChange: (open: boolean) => void;
}

export const BookInfo: React.FC<BookInfoProps> = ({ metadata, coverUrl, isOpen, onOpenChange }) => {
    if (!metadata) return null;

    const subjects = metadata.subject
        ? (Array.isArray(metadata.subject) ? metadata.subject : [metadata.subject])
        : [];

    return (
        <>
            {/* Backdrop */}
            <div
                className={`absolute inset-0 bg-black/50 backdrop-blur-sm z-[150] transition-opacity duration-300 ${isOpen ? 'opacity-100' : 'opacity-0 pointer-events-none'}`}
                onClick={() => onOpenChange(false)}
            />
            {/* Slide-over Panel */}
            <div
                className={`absolute left-0 top-0 bottom-0 w-[300px] bg-white border-r border-zinc-200 z-[150] transition-transform duration-300 transform ${isOpen ? 'translate-x-0' : '-translate-x-full'}`}
            >
                <div className="h-full flex flex-col">
                    <div className="p-4 border-b border-zinc-100 flex justify-between items-center">
                        <h2 className="text-sm font-semibold text-zinc-900">Book Details</h2>
                        <button onClick={() => onOpenChange(false)} className="text-zinc-500 hover:text-zinc-900">
                            ✕
                        </button>
                    </div>
                    <ScrollArea className="flex-1">
                        <div className="p-4 space-y-4">
                            {/* Cover & Title Section */}
                            <div className="flex flex-row items-start gap-3">
                                {coverUrl ? (
                                    <div className="shrink-0 relative shadow-md rounded overflow-hidden border border-zinc-200 w-[80px]">
                                        <img src={coverUrl} alt={metadata.title || "Book Cover"} className="w-full h-auto object-cover" />
                                    </div>
                                ) : (
                                    <div className="shrink-0 w-[80px] h-[120px] bg-zinc-100 rounded border border-zinc-200 flex items-center justify-center">
                                        <span className="text-[10px] text-zinc-400">No Cover</span>
                                    </div>
                                )}

                                <div className="flex-1 min-w-0">
                                    <h2 className="text-base font-bold leading-tight text-zinc-900">{metadata.title || 'Untitled'}</h2>
                                    <p className="text-xs text-zinc-500 mt-1">{metadata.creator || 'Unknown Author'}</p>
                                </div>
                            </div>

                            <Separator className="bg-zinc-100" />

                            {/* Description */}
                            {metadata.description && (
                                <div className="space-y-1">
                                    <Label className="text-zinc-700 text-xs font-semibold">Synopsis</Label>
                                    <div
                                        className="text-zinc-600 text-xs leading-relaxed prose prose-sm max-w-none line-clamp-6"
                                        dangerouslySetInnerHTML={{ __html: metadata.description }}
                                    />
                                </div>
                            )}

                            <Separator className="bg-zinc-100" />

                            {/* Details Grid */}
                            <div className="grid grid-cols-1 gap-2 text-xs">
                                {metadata.publisher && (
                                    <div className="flex justify-between">
                                        <span className="text-zinc-400 uppercase tracking-wider text-[10px]">Publisher</span>
                                        <span className="text-zinc-700 text-right truncate pl-2">{metadata.publisher}</span>
                                    </div>
                                )}
                                {metadata.pubdate && (
                                    <div className="flex justify-between">
                                        <span className="text-zinc-400 uppercase tracking-wider text-[10px]">Date</span>
                                        <span className="text-zinc-700 text-right">{metadata.pubdate}</span>
                                    </div>
                                )}
                                {metadata.language && (
                                    <div className="flex justify-between">
                                        <span className="text-zinc-400 uppercase tracking-wider text-[10px]">Lang</span>
                                        <span className="text-zinc-700 uppercase text-right">{metadata.language}</span>
                                    </div>
                                )}
                            </div>

                            {/* Subjects */}
                            {subjects.length > 0 && (
                                <div className="space-y-2 pt-2">
                                    <div className="flex flex-wrap gap-1.5">
                                        {subjects.slice(0, 8).map((tag: string, i: number) => (
                                            <span key={i} className="px-1.5 py-0.5 rounded-full bg-zinc-100 border border-zinc-200 text-[10px] text-zinc-600">
                                                {tag}
                                            </span>
                                        ))}
                                    </div>
                                </div>
                            )}
                        </div>
                    </ScrollArea>
                </div>
            </div>
        </>
    );
};
