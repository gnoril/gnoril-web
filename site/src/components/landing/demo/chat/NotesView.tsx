
import React, { useState } from 'react';
import { useBookStore, useUIStore } from '@/stores';
import { FiTrash2, FiArrowLeft, FiPlus, FiMaximize, FiMinimize } from 'react-icons/fi';
import { Button } from "@/components/ui/button";
import { TiptapEditor } from './TiptapEditor';
import type { Note, TOCItem } from '@/types';

interface NotesViewProps {
    toc: TOCItem[];
    onNavigate: (href: string) => void;
    currentBookId: string;
}

export const NotesView: React.FC<NotesViewProps> = ({ toc, onNavigate, currentBookId }) => {
    const { getNotes, addNote, updateNote, deleteNote, books, setCurrentBook } = useBookStore();
    const { activeNoteId, setActiveNoteId } = useUIStore();

    // Filter notes for current book
    const notes = getNotes(currentBookId);
    // Also get all available books for potential book switching in editor
    const availableBooks = Object.keys(books).map(id => ({
        id,
        title: `Book ${id}`, // In a real app we'd have metadata
        author: 'Unknown'
    }));

    const activeNote = activeNoteId ? notes.find(n => n.id === activeNoteId) : null;
    const [editorMaximized, setEditorMaximized] = useState(false);

    const handleCreateNote = () => {
        const newNote: Note = {
            id: crypto.randomUUID(), // Assuming native crypto or polyfill
            title: 'Untitled Note',
            content: '',
            createdAt: Date.now(),
            updatedAt: Date.now()
        };
        addNote(currentBookId, newNote);
        setActiveNoteId(newNote.id);
    };

    const handleUpdateNote = (content: string) => {
        if (activeNoteId) {
            updateNote(currentBookId, activeNoteId, { content });
        }
    };

    if (activeNote) {
        return (
            <div className={`flex flex-col h-full bg-white text-zinc-900 ${editorMaximized ? 'fixed inset-0 z-50 p-4' : ''}`}>
                <div className="flex items-center justify-between p-2 border-b border-zinc-200 mb-2">
                    <Button variant="ghost" size="icon" onClick={() => setActiveNoteId(null)} className="hover:bg-zinc-100 text-zinc-500 hover:text-zinc-900">
                        <FiArrowLeft />
                    </Button>
                    <div className="flex-1" /> {/* Spacer */}
                    <div className="flex gap-1">
                        <Button variant="ghost" size="icon" className="hover:bg-zinc-100 text-zinc-500 hover:text-zinc-900" onClick={() => setEditorMaximized(!editorMaximized)}>
                            {editorMaximized ? <FiMinimize size={14} /> : <FiMaximize size={14} />}
                        </Button>
                        <Button variant="ghost" size="icon" className="hover:bg-zinc-100 text-zinc-500 hover:text-red-600" onClick={() => { deleteNote(currentBookId, activeNote.id); setActiveNoteId(null); }}>
                            <FiTrash2 size={14} />
                        </Button>
                    </div>
                </div>
                <div className="flex-1 overflow-hidden p-2">
                    <TiptapEditor
                        content={activeNote.content}
                        onUpdate={handleUpdateNote}
                        toc={toc}
                        annotations={useBookStore.getState().getAnnotations(currentBookId)} // Get fresh annotations
                        notes={notes}
                        availableBooks={availableBooks}
                        onNavigate={onNavigate}
                        onOpenNote={setActiveNoteId}
                        onSwitchBook={(bookId) => {
                            // Simple switch for demo
                            setCurrentBook(bookId);
                        }}
                        activeNoteId={activeNote.id}
                        bookKey={currentBookId}
                    />
                </div>
            </div>
        );
    }

    return (
        <div className="flex flex-col h-full bg-white text-zinc-900">
            <div className="flex items-center justify-between p-3 border-b border-border">
                <h3 className="text-sm font-medium">Notes</h3>
                <Button variant="ghost" size="sm" onClick={handleCreateNote}>
                    <FiPlus className="mr-1" /> New
                </Button>
            </div>
            <div className="flex-1 overflow-y-auto p-2 space-y-2">
                {notes.length === 0 ? (
                    <div className="text-center text-muted-foreground text-xs py-10">
                        No notes yet. Create one!
                    </div>
                ) : (
                    notes.map(note => (
                        <div
                            key={note.id}
                            className="bg-muted/30 p-3 rounded-lg border border-border cursor-pointer hover:bg-muted/50 transition-colors"
                            onClick={() => setActiveNoteId(note.id)}
                        >
                            <div className="flex justify-between items-start mb-1">
                                <h4 className="text-sm font-medium truncate flex-1 pr-2">{note.title || 'Untitled'}</h4>
                                <span className="text-[10px] text-muted-foreground">
                                    {new Date(note.updatedAt).toLocaleDateString()}
                                </span>
                            </div>
                            <p className="text-xs text-muted-foreground line-clamp-2">
                                {note.content ? note.content.replace(/[#*`]/g, '') : 'No content'}
                            </p>
                        </div>
                    ))
                )}
            </div>
        </div>
    );
};
