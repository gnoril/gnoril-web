
import React from 'react';
import type { Note } from '@/types/note';
import type { TOCItem } from '@/types/book';
import type { Annotation } from '@/types/annotation';
import { TiptapEditor } from './TiptapEditor';
import { Button } from "@/components/ui/button";
import { ChevronLeft, Plus, Trash2 } from 'lucide-react';

interface NotesViewProps {
    notes: Note[];
    activeNoteId: string | null;
    onSetActiveNoteId: (id: string | null) => void;
    onUpdateNote: (id: string, updates: Partial<Note>) => void;
    onDeleteNote: (id: string) => void;
    onNewNote: () => void;
    bookId: string;
    // Tiptap Props
    toc: TOCItem[];
    annotations: Annotation[];
    availableBooks: any[];
    onNavigate?: (ref: string) => void;
    onSwitchBook?: (bookId: string, context?: any) => void;
}

// Helper: stripMarkdown
const stripMarkdown = (md: string): string => {
    if (!md) return '';
    return md
        .replace(/<span[^>]*data-type="(chapterMention|highlightMention|noteMention|bookMention)"[^>]*data-label="([^"]*)"[^>]*>@?[^<]*<\/span>/g, '@$2')
        .replace(/^#{1,6}\s+/gm, '')
        .replace(/(\*\*|__)(.*?)\1/g, '$2')
        .replace(/(\*|_)(.*?)\1/g, '$2')
        .replace(/~~(.*?)~~/g, '$1')
        .replace(/\[([^\]]+)\]\([^\)]+\)/g, '$1')
        .replace(/!\[([^\]]*)\]\([^\)]+\)/g, '[Image]')
        .replace(/```[\s\S]*?```/g, '[Code]')
        .replace(/`([^`]+)`/g, '$1')
        .replace(/^>\s+/gm, '')
        .replace(/^[\*\-\+]\s+/gm, '')
        .replace(/^\d+\.\s+/gm, '')
        .replace(/<\/?[^>]+(>|$)/g, " ")
        .replace(/\s+/g, ' ')
        .trim();
};

const renderNotePreview = (content: string) => {
    const stripped = stripMarkdown(content);
    return stripped ? <span className="text-foreground/70">{stripped}</span> : <span className="text-foreground/30 italic">Empty note...</span>;
}

export const NotesView: React.FC<NotesViewProps> = (props) => {
    if (props.activeNoteId) {
        // Detail View
        const activeNote = props.notes.find(n => n.id === props.activeNoteId);
        if (!activeNote) return <div className="p-4 text-center">Note not found</div>;

        return (
            <div className="flex flex-col h-full bg-background/50">
                {/* Header */}
                <div className="flex items-center justify-between p-2 border-b border-border bg-muted/20 shrink-0">
                    <Button variant="ghost" size="sm" onClick={() => props.onSetActiveNoteId(null)} className="h-8 gap-1 text-muted-foreground hover:text-foreground">
                        <ChevronLeft size={16} /> Back
                    </Button>
                    <input
                        className="bg-transparent border-none text-sm font-medium focus:outline-none text-center flex-1 mx-2 text-foreground"
                        value={activeNote.title || 'Untitled Note'}
                        onChange={(e) => props.onUpdateNote(activeNote.id, { title: e.target.value })}
                        placeholder="Note Title"
                    />
                    <Button variant="ghost" size="icon" onClick={() => props.onDeleteNote(activeNote.id)} className="h-8 w-8 text-destructive/70 hover:text-destructive hover:bg-destructive/10">
                        <Trash2 size={16} />
                    </Button>
                </div>

                {/* Editor */}
                <div className="flex-1 overflow-y-auto p-4 scrollbar-thin">
                    <TiptapEditor
                        key={activeNote.id}
                        content={activeNote.content}
                        onUpdate={(content) => props.onUpdateNote(activeNote.id, { content, updatedAt: Date.now() })}
                        toc={props.toc}
                        annotations={props.annotations}
                        notes={props.notes}
                        availableBooks={props.availableBooks}
                        activeNoteId={activeNote.id}
                        bookKey={props.bookId}
                        onNavigate={props.onNavigate}
                        onOpenNote={props.onSetActiveNoteId}
                        onSwitchBook={props.onSwitchBook}
                    />
                </div>
            </div>
        );
    }

    // List View
    return (
        <div className="flex flex-col h-full">
            <div className="p-4 border-b border-border flex justify-between items-center shrink-0">
                <h2 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">My Notes</h2>
                <Button size="sm" onClick={props.onNewNote} className="h-7 text-xs bg-primary/20 text-primary hover:bg-primary/30 border border-primary/20">
                    <Plus size={14} className="mr-1" /> New Note
                </Button>
            </div>
            <div className="flex-1 overflow-y-auto p-2 space-y-2">
                {props.notes.length === 0 ? (
                    <div className="text-center p-8 text-muted-foreground text-sm">No notes yet.</div>
                ) : (
                    props.notes.sort((a, b) => b.updatedAt - a.updatedAt).map(note => (
                        <div
                            key={note.id}
                            onClick={() => props.onSetActiveNoteId(note.id)}
                            className="group p-3 rounded-xl border border-border bg-card/50 hover:bg-card hover:border-primary/20 cursor-pointer transition-all"
                        >
                            <div className="flex justify-between items-start mb-1">
                                <span className="font-medium text-sm text-foreground/90 group-hover:text-primary transition-colors">
                                    {note.title || 'Untitled Note'}
                                </span>
                                <span className="text-[10px] text-muted-foreground">
                                    {new Date(note.updatedAt).toLocaleDateString()}
                                </span>
                            </div>
                            <div className="text-xs text-muted-foreground line-clamp-2 h-8 overflow-hidden">
                                {renderNotePreview(note.content)}
                            </div>
                        </div>
                    ))
                )}
            </div>
        </div>
    );
};
