import { useState, useEffect, useRef, useCallback } from 'react';
import { Document, Page, pdfjs } from 'react-pdf';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.mjs?url';
import 'react-pdf/dist/Page/TextLayer.css';
import 'react-pdf/dist/Page/AnnotationLayer.css';
import { FiChevronLeft, FiChevronRight, FiZoomIn, FiZoomOut } from 'react-icons/fi';
import { Button } from './ui/button';
import { ReaderHeader } from './reader/ReaderHeader';
import { ReaderLayout } from './reader/ReaderLayout';

import { ChatSidebar } from './chat/ChatSidebar';
import { TOCSidebar } from './reader/TOCSidebar';
import type { TOCItem } from '@/types';
import type { SidebarState } from '@/types/reader';

import { useBookStore } from '@/stores';
import type { Annotation } from '@/stores';
import { useUnifiedSyncContext } from '@/contexts/UnifiedSyncContext';
import { SelectionMenu } from './reader/SelectionMenu';
import { NotePopup } from './reader/NotePopup';
import { RSVPReader } from './reader/RSVPReader';
import { LinkConfirmDialog } from './reader/LinkConfirmDialog';

// Configure PDF Worker
pdfjs.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
interface PdfReaderProps {
    data: any;
    onClose: () => void;
    availableBooks?: { id: string; title: string; lastOpened: number; author?: string; isbn?: string; coverImage?: string }[];
    bookId?: string;
    onSwitchBook?: (bookId: string) => void;
    sidebarState?: SidebarState;
    onOpenChat?: (sessionId?: string) => void;
    onOpenNotes?: (noteId?: string) => void;
    onOpenToc?: () => void;
    onOpenHighlights?: () => void;
    onCloseSidebar?: () => void;
    onChatSessionChange?: (sessionId: string) => void;
    onNoteChange?: (noteId: string) => void;
    onProgressChange?: (progress: number) => void;
}

export default function PdfReader({
    data,
    onClose,
    availableBooks = [],
    bookId,
    onSwitchBook,
    sidebarState,
    onOpenChat,
    onOpenNotes,
    onOpenToc,
    onOpenHighlights,
    onCloseSidebar,
    onChatSessionChange,
    onNoteChange,
    onProgressChange
}: PdfReaderProps) {
    // State initialization
    const [numPages, setNumPages] = useState<number>(0);
    const [currentPage, setCurrentPage] = useState<number>(1);
    const [scale, setScale] = useState(1.0);
    const [title, setTitle] = useState('PDF Document');
    const [sidebarWidth, setSidebarWidth] = useState(() => typeof window !== 'undefined' ? window.innerWidth * 0.45 : 400);

    const [toc, setToc] = useState<TOCItem[]>([]);
    const books = useBookStore(state => state.books);
    const annotations = bookId && books[bookId] ? books[bookId].annotations : [];
    const [activeAnnotation, setActiveAnnotation] = useState<{ x: number; y: number; data: Annotation } | null>(null);
    const [selectionMenu, setSelectionMenu] = useState<{ x: number, y: number, text: string, rects: { x: number; y: number; w: number; h: number }[] } | null>(null);
    const [selectedSegments, setSelectedSegments] = useState<{ text: string; cfiRange: string }[]>([]);
    const [pendingLink, setPendingLink] = useState<string | null>(null);
    const [containerWidth, setContainerWidth] = useState<number>(800);

    // RSVP State
    const [pdfDocument, setPdfDocument] = useState<any>(null);
    const [showRSVP, setShowRSVP] = useState(false);
    const [initialRSVPText, setInitialRSVPText] = useState("");

    const containerRef = useRef<HTMLDivElement>(null);
    const isChatOpen = sidebarState?.type === 'chat' || sidebarState?.type === 'notes' || sidebarState?.type === 'highlights';

    // Unified Sync Context
    const { send, connected } = useUnifiedSyncContext();
    const { addAnnotation, updateAnnotation, getRsvpProgress, updateRsvpProgress, updateReadingProgress, initializeBook } = useBookStore();

    // Initialize book in store on mount/bookId change
    useEffect(() => {
        if (bookId) {
            initializeBook(bookId);
        }
    }, [bookId, initializeBook]);

    // Subscribe to reactive reading progress
    const storedProgress = useBookStore(state => bookId ? state.books[bookId]?.readingProgress : undefined);

    // Track meaningful interaction/restoration
    const [hasRestored, setHasRestored] = useState(false);
    const lastSyncedCfi = useRef<string | null>(null);
    const pendingUpdateCfi = useRef<string | null>(null);
    const lastProcessedCfi = useRef<string | null>(null); // To detect actual store updates vs re-renders from local nav

    // Reset restoration state when switching books
    useEffect(() => {
        setHasRestored(false);
        lastSyncedCfi.current = null;
        pendingUpdateCfi.current = null;
        lastProcessedCfi.current = null;
    }, [bookId]);

    // Restore initial progress on mount or when data becomes available
    useEffect(() => {
        if (bookId && numPages > 0 && !hasRestored) {
            // If we have stored progress, attempt restore
            if (storedProgress?.currentCfi) {
                const savedPage = parseInt(storedProgress.currentCfi, 10);
                if (!isNaN(savedPage) && savedPage > 0 && savedPage <= numPages) {
                    console.log('Restoring PDF progress to:', savedPage);
                    // Mark as synced to avoid echoing initial restore
                    lastSyncedCfi.current = storedProgress.currentCfi;
                    lastProcessedCfi.current = storedProgress.currentCfi;
                    setCurrentPage(savedPage);
                    setHasRestored(true);
                }
            }
            // If storedProgress is loaded but empty (new book), we can mark as restored
            else if (storedProgress) {
                setHasRestored(true);
            }
        }
    }, [bookId, numPages, storedProgress, hasRestored]);

    // Live Sync: React to remote progress updates
    useEffect(() => {
        if (!storedProgress || !hasRestored || !bookId) return;

        // Ignore if the store value hasn't actually changed (prevents local nav from triggering "sync" against old store data)
        if (storedProgress.currentCfi === lastProcessedCfi.current) {
            return;
        }
        lastProcessedCfi.current = storedProgress.currentCfi;

        const remotePage = parseInt(storedProgress.currentCfi, 10);

        // If we have a pending update (we just moved), ignore incoming unless it matches our move (confirmation)
        if (pendingUpdateCfi.current) {
            if (storedProgress.currentCfi === pendingUpdateCfi.current) {
                // Confirmation received, clear pending
                pendingUpdateCfi.current = null;
            } else {
                console.log('Ignoring remote sync (waiting for confirmation):', remotePage, 'Pending:', pendingUpdateCfi.current);
                return;
            }
        }

        // Sync if remote page follows valid format and is different from current
        if (!isNaN(remotePage) && remotePage > 0 && remotePage <= numPages && remotePage !== currentPage) {
            console.log('Syncing PDF from remote:', remotePage);
            lastSyncedCfi.current = storedProgress.currentCfi;
            setCurrentPage(remotePage);
        }
    }, [storedProgress, hasRestored, bookId, numPages, currentPage]);

    useEffect(() => {
        if (containerRef.current) {
            const observer = new ResizeObserver(entries => {
                if (entries[0]) setContainerWidth(entries[0].contentRect.width);
            });
            observer.observe(containerRef.current);
            return () => observer.disconnect();
        }
    }, []);

    // Placeholder Handlers (Minimal Implementation to pass build)
    const handleSaveHighlight = (color: string) => {
        if (!selectionMenu) return;
        const annot: Annotation = {
            cfiRange: `${currentPage}-${Date.now()}`,
            type: 'highlight',
            color,
            text: selectionMenu.text,
            rects: selectionMenu.rects,
            style: 'background',
            chapter: `Page ${currentPage}`
        };

        if (bookId) {
            // Always add to store first for optimistic update
            addAnnotation(bookId, annot);

            // Then sync to server via WebSocket if connected
            if (connected) {
                send({ type: 'create', entity: 'annotation', bookId, data: { ...annot, rectsJson: JSON.stringify(annot.rects) } });
            }
        }
        setSelectionMenu(null);
    };

    const handleSaveNote = (note: string, color: string) => {
        if (!selectionMenu) return;
        const annot: Annotation = {
            cfiRange: `${currentPage}-${Date.now()}`,
            type: 'note',
            color,
            text: selectionMenu.text,
            rects: selectionMenu.rects,
            note,
            style: 'background',
            chapter: `Page ${currentPage}`
        };

        if (bookId) {
            // Always add to store first for optimistic update
            addAnnotation(bookId, annot);

            // Then sync to server via WebSocket if connected
            if (connected) {
                send({ type: 'create', entity: 'annotation', bookId, data: { ...annot, rectsJson: JSON.stringify(annot.rects) } });
            }
        }
        setSelectionMenu(null);
    };

    const handleDeleteAnnotation = () => {
        if (!activeAnnotation) return;
        if (connected && activeAnnotation.data.id && bookId) {
            send({ type: 'delete', entity: 'annotation', bookId, entityId: activeAnnotation.data.id });
        } else {
            console.warn("WS disconnected");
        }
        setActiveAnnotation(null);
    };

    const handleEditAnnotation = (note: string) => {
        if (!activeAnnotation) return;

        // Optimistic local update
        updateAnnotation(bookId || 'temp', activeAnnotation.data.cfiRange, { note });

        // Lookup fresh ID from store since activeAnnotation state might be stale
        const freshAnnotation = annotations.find(a => a.cfiRange === activeAnnotation.data.cfiRange);
        const realId = freshAnnotation?.id || activeAnnotation.data.id;

        // Send to server if connected and check for ID to ensure it's not a temp/offline one
        if (connected && realId && bookId) {
            send({
                type: 'update',
                entity: 'annotation',
                bookId,
                entityId: realId,
                data: { note }
            });
        }
    };

    const handleColorChange = (color: string) => {
        if (!activeAnnotation) return;
        updateAnnotation(bookId || 'temp', activeAnnotation.data.cfiRange, { color });

        const freshAnnotation = annotations.find(a => a.cfiRange === activeAnnotation.data.cfiRange);
        const realId = freshAnnotation?.id || activeAnnotation.data.id;

        if (connected && realId && bookId) {
            send({
                type: 'update',
                entity: 'annotation',
                bookId,
                entityId: realId,
                data: { color }
            });
        }
    };

    const handleAddToChat = () => {
        if (!selectionMenu) return;
        setSelectedSegments(prev => [...prev, { text: selectionMenu.text, cfiRange: selectionMenu.text.substring(0, 10) }]);
        if (onOpenChat) onOpenChat();
        setSelectionMenu(null);
    };

    const handleContainerClick = () => {
        // Don't clear if user just made a selection (mouseup will handle it)
        const selection = window.getSelection();
        if (selection && !selection.isCollapsed && selection.toString().trim()) {
            return; // User is selecting text, don't clear
        }
        setSelectionMenu(null);
        setActiveAnnotation(null);
    };

    const handleLinkConfirm = () => {
        if (pendingLink) {
            window.open(pendingLink, '_blank');
            setPendingLink(null);
        }
    };

    const handleViewModeChange = (mode: string) => {
        if (mode === 'chat' && onOpenChat) onOpenChat();
        if (mode === 'notes' && onOpenNotes) onOpenNotes();
        if (mode === 'highlights' && onOpenHighlights) onOpenHighlights();
    };

    // Text Selection Handler
    useEffect(() => {
        const handleMouseUp = (e: MouseEvent) => {
            const selection = window.getSelection();
            if (!selection || selection.isCollapsed || !selection.toString().trim()) {
                return;
            }

            const text = selection.toString().trim();
            const range = selection.getRangeAt(0);
            const rects = Array.from(range.getClientRects());

            if (rects.length === 0) return;

            // Find the PDF page element (react-pdf renders a .react-pdf__Page element)
            const container = containerRef.current;
            if (!container) return;

            // Get the actual PDF page element for accurate positioning
            const pageElement = container.querySelector('.react-pdf__Page');
            if (!pageElement) return;

            const pageRect = pageElement.getBoundingClientRect();

            // Convert to percentage positions relative to the PDF page
            const relativeRects = rects.map(rect => ({
                x: ((rect.left - pageRect.left) / pageRect.width) * 100,
                y: ((rect.top - pageRect.top) / pageRect.height) * 100,
                w: (rect.width / pageRect.width) * 100,
                h: (rect.height / pageRect.height) * 100
            }));

            // Position menu at mouse location
            setSelectionMenu({
                x: e.clientX,
                y: e.clientY,
                text,
                rects: relativeRects
            });
        };

        document.addEventListener('mouseup', handleMouseUp);
        return () => document.removeEventListener('mouseup', handleMouseUp);
    }, [currentPage]);

    // Helper to get text from a page
    const getPageText = async (pageArg: number): Promise<string | null> => {
        if (!pdfDocument || pageArg < 1 || pageArg > numPages) return null;
        try {
            const page = await pdfDocument.getPage(pageArg);
            const content = await page.getTextContent();
            return content.items.map((item: any) => item.str).join(' ');
        } catch (e) {
            console.error("Failed to extract text", e);
            return null;
        }
    };

    const handleRSVPNext = async () => {
        const nextPageNum = currentPage + 1;
        if (nextPageNum > numPages) return null;

        setCurrentPage(nextPageNum);
        return await getPageText(nextPageNum);
    };

    const handleRSVPPrev = async () => {
        const prevPageNum = currentPage - 1;
        if (prevPageNum < 1) return null;

        setCurrentPage(prevPageNum);
        return await getPageText(prevPageNum);
    };

    const handleToggleRSVP = async () => {
        if (!showRSVP) {
            // Open: Fetch current page text first
            const text = await getPageText(currentPage);
            if (text) {
                setInitialRSVPText(text);
                setShowRSVP(true);
            }
        } else {
            setShowRSVP(false);
        }
    };

    // Load PDF Metadata & TOC
    const onDocumentLoadSuccess = useCallback(async (pdf: any) => {
        setPdfDocument(pdf);
        setNumPages(pdf.numPages);
        console.log('PDF Loaded. Pages:', pdf.numPages);

        try {
            const outline = await pdf.getOutline();
            console.log('Raw PDF Outline:', outline);

            if (outline && outline.length > 0) {
                const processItems = async (items: any[]): Promise<TOCItem[]> => {
                    const result: TOCItem[] = [];
                    for (const item of items) {
                        try {
                            let dest = item.dest;
                            let pageIndex = -1;

                            // If dest is a string, resolve it to the explicit array destination
                            if (typeof dest === 'string') {
                                dest = await pdf.getDestination(dest);
                            }

                            if (Array.isArray(dest)) {
                                const ref = dest[0];
                                if (ref) {
                                    // ref is { num: number, gen: number } usually
                                    // use .catch to safely handle page index failure (e.g. invalid ref)
                                    pageIndex = await pdf.getPageIndex(ref).catch(() => -1);
                                }
                            }

                            const tocItem: TOCItem = {
                                id: Math.random().toString(36).substr(2, 9),
                                label: item.title || 'Untitled Section',
                                href: pageIndex >= 0 ? `page_${pageIndex + 1}` : '#',
                                // Recursively process subitems if they exist
                                subitems: item.items && item.items.length > 0 ? await processItems(item.items) : undefined
                            };
                            result.push(tocItem);
                        } catch (err) {
                            console.warn('Error processing TOC item:', item.title, err);
                            // Push a fallback item so we don't lose the tree structure or siblings
                            result.push({
                                id: Math.random().toString(36).substr(2, 9),
                                label: item.title || 'Error Item',
                                href: '#',
                                subitems: undefined
                            });
                        }
                    }
                    return result;
                };

                const processedToc = await processItems(outline);
                console.log('Processed TOC items:', processedToc.length);
                setToc(processedToc);
            } else {
                console.log('No outline found in this PDF.');
            }
        } catch (e) {
            console.error('Error loading outline:', e);
        }
        try {
            const meta = await pdf.getMetadata();
            if (meta?.info?.Title) {
                setTitle(meta.info.Title);
            }
        } catch (e) {
            console.warn('Error loading metadata:', e);
        }
    }, []);

    const handleNavigate = (href: string) => {
        let page = NaN;
        if (href.startsWith('page_')) {
            page = parseInt(href.replace('page_', ''));
        } else {
            // Handle "PageNumber-Timestamp" format for highlights (parseInt parses up to non-digit)
            page = parseInt(href);
        }

        if (!isNaN(page) && page > 0) {
            setCurrentPage(page);
        }
    };

    // Navigation
    const prevPage = () => setCurrentPage(p => Math.max(p - 1, 1));
    const nextPage = () => setCurrentPage(p => Math.min(p + 1, numPages));

    // Zoom
    const zoomIn = () => setScale(s => Math.min(s + 0.25, 3));
    const zoomOut = () => setScale(s => Math.max(s - 0.25, 0.5));

    // Keyboard navigation
    useEffect(() => {
        const handleKeyDown = (e: KeyboardEvent) => {
            const target = e.target as HTMLElement;
            if (['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName) || target.isContentEditable) {
                return;
            }

            if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
                prevPage();
            } else if (e.key === 'ArrowRight' || e.key === 'ArrowDown' || e.key === ' ') {
                e.preventDefault();
                nextPage();
            } else if (e.key === 'Escape') {
                onClose();
            } else if (e.key === '+' || e.key === '=') {
                zoomIn();
            } else if (e.key === '-') {
                zoomOut();
            }
        };

        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [numPages]); // numPages dependency for bounds check implicitly handled by setters

    // Progress calc needed for effect below
    const progress = numPages > 0 ? Math.round((currentPage / numPages) * 100) : 0;


    // Report progress changes
    useEffect(() => {
        if (progress > 0 && hasRestored && bookId) {
            // Update local store immediately to prevent "sync revert"
            updateReadingProgress(bookId, currentPage.toString(), scale, progress);

            onProgressChange?.(progress);

            const cfi = currentPage.toString();
            // Only send if this is NOT a reflection of the last synced remote state
            if (cfi !== lastSyncedCfi.current) {
                if (connected) {
                    send({
                        type: 'update',
                        entity: 'progress',
                        bookId,
                        data: {
                            progressPercent: progress,
                            currentCfi: cfi,
                            scale: scale
                        }
                    });
                    // Mark this as our "last synced" state so we don't echo back our own echo (if server echoed)
                    lastSyncedCfi.current = cfi;
                    // Also mark as pending confirmation to block stale incoming messages
                    pendingUpdateCfi.current = cfi;
                    // Timeout safety
                    setTimeout(() => {
                        if (pendingUpdateCfi.current === cfi) {
                            pendingUpdateCfi.current = null;
                        }
                    }, 5000);
                }
            }
        }
    }, [progress, onProgressChange, connected, send, hasRestored, currentPage, bookId, scale, updateReadingProgress]);
    return (
        <>
            <style>{`
                /* PDF Page Container */
                .react-pdf__Document {
                    display: flex;
                    flex-direction: column;
                    align-items: center;
                }
                
                .react-pdf__Page {
                    margin: 20px auto;
                    background-color: transparent !important;
                    user-select: text;
                }

                /* Dark mode filter for the page content */
                :global(.dark) .react-pdf__Page__canvas,
                :global(.dark) .react-pdf__Page__textContent {
                   filter: invert(1) hue-rotate(180deg) contrast(1.5);
                }
                
                /* Text Selection Highlight - Blue */
                ::selection {
                    background: rgba(59, 130, 246, 0.5) !important; /* Blue-500 equivalent */
                    color: white;
                }
                
                ::-moz-selection {
                    background: rgba(59, 130, 246, 0.5) !important;
                    color: white;
                }
                
                /* Ensure text layer aligns perfectly and is invisible but selectable */
                .react-pdf__Page__textContent {
                    opacity: 1 !important;
                    color: transparent !important;
                }
                
                .react-pdf__Page__textContent span {
                    color: transparent !important;
                }

                :global(.dark) .react-pdf__Page__textContent {
                    mix-blend-mode: screen;
                }
                
                /* Hide default scrollbars */
                .scrollbar-hide::-webkit-scrollbar {
                    display: none;
                }
            `}</style>

            <ReaderLayout
                isSidebarOpen={!!isChatOpen}
                sidebarWidth={sidebarWidth}
                onSidebarResize={setSidebarWidth}
                header={
                    <ReaderHeader
                        title={title}
                        subtitle={`Page ${currentPage} of ${numPages}`}
                        progress={progress}
                        onClose={onClose}
                        onToggleChat={() => isChatOpen ? onCloseSidebar?.() : onOpenChat?.()}
                        onToggleTOC={() => sidebarState?.type === 'toc' ? onCloseSidebar?.() : onOpenToc?.()}
                        onToggleRSVP={handleToggleRSVP}
                        isChatOpen={!!isChatOpen}
                        isTocOpen={sidebarState?.type === 'toc'}
                        leftControls={
                            <>
                                <Button variant="ghost" size="icon" onClick={zoomOut} className="bg-background border border-border hover:bg-accent shadow-sm">
                                    <FiZoomOut size={18} />
                                </Button>
                                <span className="text-sm text-foreground w-14 text-center font-mono">
                                    {Math.round(scale * 100)}%
                                </span>
                                <Button variant="ghost" size="icon" onClick={zoomIn} className="bg-background border border-border hover:bg-accent shadow-sm">
                                    <FiZoomIn size={18} />
                                </Button>
                            </>
                        }
                    />
                }
                content={
                    <div
                        className="flex-1 relative h-full min-w-0 transition-all duration-300"
                        ref={containerRef}
                        onClick={handleContainerClick}
                    >
                        <div className="absolute inset-0 overflow-auto flex justify-center scrollbar-hide bg-background" style={{ scrollbarWidth: 'none' }}>
                            <Document
                                file={data}
                                onLoadSuccess={onDocumentLoadSuccess}
                                loading={<div className="text-white/50 mt-10">Loading PDF...</div>}
                                error={<div className="text-red-400 mt-10">Error loading PDF. Please try again.</div>}
                            >
                                <Page
                                    pageNumber={currentPage}
                                    scale={scale}
                                    width={containerWidth}
                                    renderTextLayer={true}
                                    renderAnnotationLayer={true}
                                    className="transition-transform duration-200"
                                >
                                    {/* Visual Highlights Overlay */}
                                    <div className="absolute inset-0 pointer-events-none z-10">
                                        {annotations
                                            .filter(a => a.cfiRange.startsWith(`${currentPage}-`) && a.rects && a.rects.length > 0)
                                            .map((annotation) => (
                                                annotation.rects?.map((rect, idx) => (
                                                    <div
                                                        key={`${annotation.cfiRange}-${idx}`}
                                                        className="absolute cursor-pointer hover:opacity-50 transition-opacity"
                                                        style={{
                                                            left: `${rect.x}%`,
                                                            top: `${rect.y}%`,
                                                            width: `${rect.w}%`,
                                                            height: `${rect.h}%`,
                                                            backgroundColor: annotation.style === 'underline' ? 'transparent' :
                                                                annotation.style === 'strike' ? 'transparent' :
                                                                    annotation.style === 'text' ? 'transparent' :
                                                                        annotation.color,
                                                            borderBottom: annotation.style === 'underline' ? `2px solid ${annotation.color}` : 'none',
                                                            textDecoration: annotation.style === 'strike' ? 'line-through' : 'none',
                                                            opacity: 0.3,
                                                            pointerEvents: 'auto'
                                                        }}
                                                        onClick={(e) => {
                                                            e.stopPropagation();
                                                            setActiveAnnotation({
                                                                x: e.clientX,
                                                                y: e.clientY,
                                                                data: annotation
                                                            });
                                                        }}
                                                    >
                                                        {annotation.style === 'strike' && (
                                                            <div className="w-full h-[2px] bg-red-500 absolute top-1/2 -translate-y-1/2" style={{ backgroundColor: annotation.color }} />
                                                        )}
                                                    </div>
                                                ))
                                            ))
                                        }
                                    </div>
                                </Page>
                            </Document>

                            {/* Highlight Popover */}
                            {selectionMenu && (
                                <SelectionMenu
                                    x={selectionMenu.x}
                                    y={selectionMenu.y}
                                    onHighlight={handleSaveHighlight}
                                    onAddNote={handleSaveNote}
                                    onAddToChat={handleAddToChat}
                                    onClose={() => {
                                        setSelectionMenu(null);
                                        window.getSelection()?.removeAllRanges();
                                    }}
                                    isPdf={true}
                                />
                            )}

                            {/* Existing Highlight Popup */}
                            {activeAnnotation && (
                                <NotePopup
                                    x={activeAnnotation.x}
                                    y={activeAnnotation.y}
                                    annotation={activeAnnotation.data}
                                    onClose={() => setActiveAnnotation(null)}
                                    onDelete={handleDeleteAnnotation}
                                    onEdit={handleEditAnnotation}
                                    onColorChange={handleColorChange}
                                />
                            )}
                        </div>

                        {/* Navigation buttons */}
                        <button
                            className="absolute left-4 top-1/2 transform -translate-y-1/2 z-30 p-2 rounded-full bg-background/80 text-foreground/70 hover:bg-accent backdrop-blur-sm transition-all disabled:opacity-0 disabled:pointer-events-none shadow-md border border-border"
                            onClick={prevPage}
                            disabled={currentPage <= 1}
                        >
                            <FiChevronLeft size={32} />
                        </button>
                        <button
                            className="absolute right-4 top-1/2 transform -translate-y-1/2 z-30 p-2 rounded-full bg-background/80 text-foreground/70 hover:bg-accent backdrop-blur-sm transition-all disabled:opacity-0 disabled:pointer-events-none shadow-md border border-border"
                            onClick={nextPage}
                            disabled={currentPage >= numPages}
                        >
                            <FiChevronRight size={32} />
                        </button>
                    </div>
                }
                sidebar={
                    <ChatSidebar
                        isOpen={!!isChatOpen}
                        width={sidebarWidth}
                        onClose={onCloseSidebar ?? (() => { })}
                        bookKey={bookId || 'unknown_book'}

                        // Chat Props
                        currentSessionId={sidebarState?.sessionId || null}
                        onSessionChange={onChatSessionChange}

                        // Note Props
                        currentNoteId={sidebarState?.noteId || null}
                        onNoteChange={onNoteChange}

                        // View Mode
                        viewMode={sidebarState?.type === 'chat' || sidebarState?.type === 'notes' || sidebarState?.type === 'highlights' ? sidebarState.type : 'chat'}
                        onViewModeChange={handleViewModeChange}

                        // Data
                        toc={toc}
                        annotations={annotations}
                        selectedSegments={selectedSegments}
                        onRemoveSegment={(index) => setSelectedSegments(prev => prev.filter((_, i) => i !== index))}
                        onClearSegments={() => setSelectedSegments([])}

                        onNavigate={handleNavigate}
                        availableBooks={availableBooks.map(b => ({
                            id: b.id,
                            title: b.title,
                            lastOpened: b.lastOpened,
                            author: b.author,
                            isbn: b.isbn,
                            coverImage: b.coverImage
                        }))}
                        onSwitchBook={onSwitchBook}
                    />
                }
                toc={
                    <TOCSidebar
                        isOpen={sidebarState?.type === 'toc'}
                        onToggle={() => onCloseSidebar?.()}
                        toc={toc}
                        onNavigate={handleNavigate}
                        currentSpineIndex={currentPage}
                        getSpineIndexByHref={(href) => parseInt(href.replace('page_', ''))}
                    />
                }
                externalDialog={
                    <LinkConfirmDialog
                        href={pendingLink}
                        onConfirm={handleLinkConfirm}
                        onCancel={() => setPendingLink(null)}
                    />
                }
            />

            {/* RSVP Reader Overlay */}
            {showRSVP && bookId && (() => {
                const savedProgress = getRsvpProgress(bookId);
                return (
                    <RSVPReader
                        initialText={initialRSVPText}
                        title={`Page ${currentPage}`}
                        onClose={() => setShowRSVP(false)}
                        onNextChunk={handleRSVPNext}
                        onPrevChunk={handleRSVPPrev}
                        initialWordIndex={savedProgress?.chunkIndex === currentPage ? savedProgress.wordIndex : 0}
                        initialWpm={savedProgress?.wpm}
                        initialFontSize={savedProgress?.fontSize}
                        onPositionChange={(pos) => updateRsvpProgress(bookId, {
                            chunkIndex: currentPage,
                            wordIndex: pos.wordIndex,
                            wpm: pos.wpm,
                            fontSize: pos.fontSize
                        })}
                    />
                );
            })()}
        </>
    );
}


