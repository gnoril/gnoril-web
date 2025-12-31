
import { useParams, useNavigate, useLocation, Navigate } from 'react-router-dom';
import { useEffect, useState, useMemo } from 'react';
import EpubReader from '@/components/EpubReader';
import PdfReader from '@/components/PdfReader';
import { fetchBook, fetchBooks } from '@/services/api';
import { useBookStore } from '@/stores/bookStore';
import { updateLastOpened, type StoredBook } from '@/utils/storage'; // Keep updateLastOpened/StoredBook for type compatibility or migration interaction if needed. 
// Ideally we should move away from them. 
// Re-defining StoredBook-like interface locally or importing UIBook if exported.
// For now, let's just use 'any' or simple interface for availableBooks to avoid circular dep if I export UIBook from Library (which I didn't export).

interface UIBookReader {
    id: string;
    title: string;
    coverImage?: string;
    // ... minimal set needed for sidebar
}

export function BookReader() {
    const { bookId } = useParams<{ bookId: string }>();
    const navigate = useNavigate();
    const location = useLocation();

    const [bookData, setBookData] = useState<ArrayBuffer | null>(null);
    const [loading, setLoading] = useState(true);
    const [availableBooks, setAvailableBooks] = useState<any[]>([]); // Using any to simplify transition
    const [fileType, setFileType] = useState<'epub' | 'pdf'>('epub');

    // Load book data
    const setCurrentBook = useBookStore(state => state.setCurrentBook);

    // Load book data
    useEffect(() => {
        if (!bookId) {
            setLoading(false);
            return;
        }

        // Initialize store for this book (fetches progress, notes, etc.)
        setCurrentBook(bookId);

        const load = async () => {
            try {
                setLoading(true);
                // 1. Fetch metadata
                const bookMeta = await fetchBook(bookId);
                setFileType(bookMeta.file_type || 'epub');

                // 2. Fetch file content
                // Resolve URL: if starts with /uploads, just fetch it (assuming proxy or relative)
                // api.ts calls are usually to /api/..., but file_url might be /uploads/foo.epub
                // If createBook saved /uploads/..., then fetching /uploads/... works.
                let url = bookMeta.file_url;
                if (!url.startsWith('http')) {
                    // Ensure it starts with / if not
                    if (!url.startsWith('/')) url = '/' + url;
                }

                const response = await fetch(url);
                if (!response.ok) throw new Error("Failed to download book file");

                const blob = await response.blob();
                const buffer = await blob.arrayBuffer();
                setBookData(buffer);

                // 3. Load available books for sidebar
                try {
                    const booksRes = await fetchBooks();
                    const books = booksRes.books || [];
                    setAvailableBooks(books.map((b: any) => ({
                        id: b.id,
                        title: b.title,
                        coverImage: b.cover_image_url
                    })));
                } catch (e) {
                    console.warn("Failed to load available books", e);
                }

                // TODO: Update last opened on backend
                // updateLastOpened(bookId); // Deprecated local call
            } catch (error) {
                console.error("Error loading book:", error);
            } finally {
                setLoading(false);
            }
        };

        load();
    }, [bookId]);

    // Determine sidebar state from URL
    const sidebarState = useMemo(() => {
        const path = location.pathname;

        // Extract session/note IDs from URL
        const chatMatch = path.match(/\/book\/[^/]+\/chat(?:\/([^/]+))?/);
        const notesMatch = path.match(/\/book\/[^/]+\/notes(?:\/([^/]+))?/);

        if (chatMatch) {
            return {
                type: 'chat' as const,
                sessionId: chatMatch[1] || null,
            };
        }

        if (notesMatch) {
            return {
                type: 'notes' as const,
                noteId: notesMatch[1] || null,
            };
        }

        if (path.includes('/toc')) {
            return { type: 'toc' as const };
        }

        if (path.includes('/highlights')) {
            return { type: 'highlights' as const };
        }

        if (path.includes('/info')) {
            return { type: 'info' as const };
        }

        return { type: null };
    }, [location.pathname]);

    // Navigation handlers
    const handleClose = () => {
        navigate('/');
    };

    const handleSwitchBook = (newBookId: string, context?: { type: 'note' | 'highlight'; id?: string }) => {
        if (context?.type === 'note' && context.id) {
            navigate(`/ book / ${newBookId} /notes/${context.id} `);
        } else if (context?.type === 'highlight') {
            // For highlights, open highlights view (CFI navigation happens via EpubReader's reading progress)
            navigate(`/ book / ${newBookId}/highlights`);
        } else {
            navigate(`/book/${newBookId}`);
        }
    };

    // Sidebar navigation
    const handleOpenChat = (sessionId?: string) => {
        if (sessionId) {
            navigate(`/book/${bookId}/chat/${sessionId}`);
        } else {
            navigate(`/book/${bookId}/chat`);
        }
    };

    const handleOpenNotes = (noteId?: string) => {
        if (noteId) {
            navigate(`/book/${bookId}/notes/${noteId}`);
        } else {
            navigate(`/book/${bookId}/notes`);
        }
    };

    const handleOpenToc = () => {
        navigate(`/book/${bookId}/toc`);
    };

    const handleOpenHighlights = () => {
        navigate(`/book/${bookId}/highlights`);
    };

    const handleCloseSidebar = () => {
        navigate(`/book/${bookId}`);
    };

    // Handle chat session changes
    const handleChatSessionChange = (sessionId: string) => {
        navigate(`/book/${bookId}/chat/${sessionId}`, { replace: true });
    };

    // Handle note selection
    const handleNoteChange = (noteId: string) => {
        navigate(`/book/${bookId}/notes/${noteId}`, { replace: true });
    };

    // Handle progress updates
    const handleProgressChange = (progress: number) => {
        if (bookId) {
            updateLastOpened(bookId, progress);
        }
    };

    if (loading) {
        return (
            <div className="min-h-screen bg-background flex items-center justify-center">
                <div className="text-muted-foreground">Loading book...</div>
            </div>
        );
    }

    if (!bookId || !bookData) {
        return <Navigate to="/" replace />;
    }

    return (
        <div className="min-h-screen bg-background text-foreground">
            {fileType === 'pdf' ? (
                <PdfReader
                    data={bookData}
                    onClose={handleClose}
                    availableBooks={availableBooks}
                    bookId={bookId}
                    onSwitchBook={handleSwitchBook}
                    sidebarState={sidebarState}
                    onOpenChat={handleOpenChat}
                    onOpenNotes={handleOpenNotes}
                    onOpenToc={handleOpenToc}
                    onOpenHighlights={handleOpenHighlights}
                    onCloseSidebar={handleCloseSidebar}
                    onChatSessionChange={handleChatSessionChange}
                    onNoteChange={handleNoteChange}
                    onProgressChange={handleProgressChange}
                />
            ) : (
                <EpubReader
                    data={bookData}
                    onClose={handleClose}
                    availableBooks={availableBooks}
                    bookId={bookId}
                    onSwitchBook={handleSwitchBook}
                    sidebarState={sidebarState}
                    onOpenChat={handleOpenChat}
                    onOpenNotes={handleOpenNotes}
                    onOpenToc={handleOpenToc}
                    onOpenHighlights={handleOpenHighlights}
                    onCloseSidebar={handleCloseSidebar}
                    onChatSessionChange={handleChatSessionChange}
                    onNoteChange={handleNoteChange}
                    onProgressChange={handleProgressChange}
                />
            )}
        </div>
    );
}
