import { useState, useEffect, useRef, useCallback } from 'react';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.mjs?url';
import { Document, Page, pdfjs } from 'react-pdf';
import { FiChevronLeft, FiChevronRight, FiZoomIn, FiZoomOut } from 'react-icons/fi';
import { Button } from './ui/button';
import { ReaderHeader } from './reader/ReaderHeader';
import { ReaderLayout } from './reader/ReaderLayout';

import { ReaderSettings, type ReaderStyle } from './reader/ReaderSettings';
import { ChatSidebar } from './chat/ChatSidebar';
import { TOCSidebar } from './reader/TOCSidebar';
import type { TOCItem } from '@/types';
import { DEFAULT_READER_SETTINGS as DEFAULT_SETTINGS, type SidebarState } from '@/types/reader';

import type { StoredBook } from '@/utils/storage';
import { useBookStore } from '@/stores';
import type { Annotation } from '@/stores';
import { SelectionMenu } from './reader/SelectionMenu';
import { NotePopup } from './reader/NotePopup';
import { LinkConfirmDialog } from './reader/LinkConfirmDialog';

// Import required styles for react-pdf
import 'react-pdf/dist/Page/TextLayer.css';
import 'react-pdf/dist/Page/AnnotationLayer.css';

// Configure PDF.js worker
// Use the version bundled with react-pdf to ensure compatibility
// Configure PDF.js worker
// Use the dynamic import URL from Vite to avoid fake worker / CORS issues
pdfjs.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;



interface PdfReaderProps {
    data: ArrayBuffer;
    onClose: () => void;
    availableBooks?: StoredBook[];
    bookId: string;
    onSwitchBook?: (bookId: string, context?: { type: 'note' | 'highlight'; id?: string }) => void;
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



export function PdfReader({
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
    const [numPages, setNumPages] = useState<number>(0);
    const [currentPage, setCurrentPage] = useState(1);
    const [scale, setScale] = useState(1.0);
    const [settings, setSettings] = useState<ReaderStyle>(DEFAULT_SETTINGS);
    const [showSettings, setShowSettings] = useState(false);
    const [title, setTitle] = useState('PDF Document');
    const [sidebarWidth, setSidebarWidth] = useState(() => typeof window !== 'undefined' ? window.innerWidth * 0.45 : 400);

    const [selectionMenu, setSelectionMenu] = useState<{ x: number, y: number, text: string, rects: { x: number; y: number; w: number; h: number }[] } | null>(null);
    const [selectedSegments, setSelectedSegments] = useState<{ text: string; cfiRange: string }[]>([]);
    const [activeAnnotation, setActiveAnnotation] = useState<{ x: number; y: number; data: Annotation } | null>(null);
    const [containerWidth, setContainerWidth] = useState<number>();
    const [toc, setToc] = useState<TOCItem[]>([{ id: 'loading', label: 'Loading TOC...', href: '#' }]);
    const [pendingLink, setPendingLink] = useState<string | null>(null);
    const containerRef = useRef<HTMLDivElement>(null);

    const handleLinkConfirm = () => {
        if (pendingLink) {
            window.open(pendingLink, '_blank');
            setPendingLink(null);
        }
    };

    const handleContainerClick = (e: React.MouseEvent) => {
        const target = e.target as HTMLElement;
        const link = target.closest('a');
        if (link) {
            const href = link.getAttribute('href');
            if (href && (href.startsWith('http') || href.startsWith('mailto'))) {
                e.preventDefault();
                setPendingLink(href);
            }
        }
    };


    // Store hooks
    const { updateReadingProgress, addAnnotation, deleteAnnotation, updateAnnotation, books } = useBookStore();
    const storedBookData = books[bookId];
    const annotations = storedBookData?.annotations || [];

    // Load progress
    useEffect(() => {
        const progress = storedBookData?.readingProgress;
        if (progress?.currentCfi) {
            const page = parseInt(progress.currentCfi);
            if (!isNaN(page) && page > 0) {
                setCurrentPage(page);
            }
        }
        if (progress?.scale) {
            setScale(progress.scale);
        }
    }, [bookId]); // Run once per book to restore position

    // Save progress
    useEffect(() => {
        if (currentPage > 0) {
            const pct = numPages > 0 ? Math.round((currentPage / numPages) * 100) : 0;
            updateReadingProgress(bookId, currentPage.toString(), scale, pct);
        }
    }, [currentPage, scale, bookId, updateReadingProgress, numPages]);

    // Container Resize Observer
    useEffect(() => {
        if (!containerRef.current) return;
        const observer = new ResizeObserver(entries => {
            const entry = entries[0];
            if (entry) {
                // Use contentRect.width but subtract a small buffer for scrollbar prevention/padding
                setContainerWidth(entry.contentRect.width - 40); // 40px margin (20px each side) matches CSS margin
            }
        });
        observer.observe(containerRef.current);
        return () => observer.disconnect();
    }, []);

    // Selection Handler
    useEffect(() => {
        const handleMouseUp = (e: MouseEvent) => {
            // Check if clicking inside selection menu
            if (e.target instanceof HTMLElement && e.target.closest('#selection-menu')) return;

            const selection = window.getSelection();
            if (!selection || selection.isCollapsed) {
                setSelectionMenu(null);
                return;
            }

            // Verify selection is within PDF container
            const container = document.querySelector('.react-pdf__Document');
            if (container && container.contains(selection.anchorNode)) {
                const range = selection.getRangeAt(0);
                const rect = range.getBoundingClientRect();

                // Calculate persistent rects relative to Page immediately
                let persistentRects: { x: number; y: number; w: number; h: number }[] = [];
                const clientRects = range.getClientRects();
                const pageElement = document.querySelector('.react-pdf__Page');
                if (pageElement) {
                    const pageRect = pageElement.getBoundingClientRect();
                    for (let i = 0; i < clientRects.length; i++) {
                        const r = clientRects[i];
                        persistentRects.push({
                            x: ((r.left - pageRect.left) / pageRect.width) * 100,
                            y: ((r.top - pageRect.top) / pageRect.height) * 100,
                            w: (r.width / pageRect.width) * 100,
                            h: (r.height / pageRect.height) * 100
                        });
                    }
                }

                setSelectionMenu({
                    x: rect.left + rect.width / 2,
                    y: rect.top,
                    text: selection.toString(),
                    rects: persistentRects
                });
            } else {
                setSelectionMenu(null);
            }
        };

        document.addEventListener('mouseup', handleMouseUp);
        return () => document.removeEventListener('mouseup', handleMouseUp);
    }, []);

    const handleSaveHighlight = (color: string, style: 'background' | 'text' | 'underline' | 'strike') => {
        if (selectionMenu) {
            addAnnotation(bookId, {
                cfiRange: `${currentPage}-${Date.now()}`,
                type: 'highlight',
                color: color,
                style: style,
                text: selectionMenu.text,
                chapter: `Page ${currentPage}`,
                rects: selectionMenu.rects
            });
            setSelectionMenu(null);
            window.getSelection()?.removeAllRanges();
        }
    };

    const handleSaveNote = (note: string, color: string) => {
        if (selectionMenu) {
            addAnnotation(bookId, {
                cfiRange: `${currentPage}-${Date.now()}`,
                type: 'note',
                color: color,
                style: 'background',
                text: selectionMenu.text,
                note: note,
                chapter: `Page ${currentPage}`,
                rects: selectionMenu.rects
            });
            setSelectionMenu(null);
            window.getSelection()?.removeAllRanges();
        }
    };

    const handleAddToChat = () => {
        if (selectionMenu) {
            setSelectedSegments(prev => [...prev, { text: selectionMenu.text, cfiRange: `${currentPage}-${Date.now()}` }]);
            onOpenChat?.();
            setSelectionMenu(null);
            window.getSelection()?.removeAllRanges();
        }
    };

    const handleDeleteAnnotation = () => {
        if (!activeAnnotation) return;
        deleteAnnotation(bookId, activeAnnotation.data.cfiRange);
        setActiveAnnotation(null);
    };

    const handleEditAnnotation = (note: string) => {
        if (!activeAnnotation) return;
        updateAnnotation(bookId, activeAnnotation.data.cfiRange, {
            note,
            type: note ? 'note' : 'highlight'
        });
        setActiveAnnotation(null);
    };

    const handleColorChange = (color: string) => {
        if (!activeAnnotation) return;
        updateAnnotation(bookId, activeAnnotation.data.cfiRange, { color });
        setActiveAnnotation(prev => prev ? ({
            ...prev,
            data: { ...prev.data, color }
        }) : null);
    };

    // Sidebar state
    const isChatOpen = sidebarState?.type === 'chat' || sidebarState?.type === 'notes' || sidebarState?.type === 'highlights';

    // Unused vars removed
    // const currentSessionId = sidebarState?.type === 'chat' ? sidebarState.sessionId : undefined;
    // const currentNoteId = sidebarState?.type === 'notes' ? sidebarState.noteId : undefined;
    // const viewMode = (sidebarState?.type === 'notes' || sidebarState?.type === 'highlights') ? sidebarState.type : 'chat';

    // View mode handler
    const handleViewModeChange = (mode: 'chat' | 'notes' | 'highlights') => {
        if (mode === 'chat') onOpenChat?.();
        else if (mode === 'notes') onOpenNotes?.();
        else if (mode === 'highlights') onOpenHighlights?.();
    };

    // Load PDF Metadata & TOC
    const onDocumentLoadSuccess = useCallback(async (pdf: any) => {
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





    const progress = numPages > 0 ? Math.round((currentPage / numPages) * 100) : 0;

    // Report progress changes
    useEffect(() => {
        if (progress > 0) {
            onProgressChange?.(progress);
        }
    }, [progress, onProgressChange]);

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
                
                /* Ensure text layer aligns perfectly */
                .react-pdf__Page__textContent {
                    opacity: 1 !important; /* Ensure selection is possible */
                }

                :global(.dark) .react-pdf__Page__textContent {
                    mix-blend-mode: screen; /* Helps with dark mode blending */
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
                        onToggleSettings={() => setShowSettings(!showSettings)}
                        onToggleChat={() => isChatOpen ? onCloseSidebar?.() : onOpenChat?.()}
                        onToggleTOC={() => sidebarState?.type === 'toc' ? onCloseSidebar?.() : onOpenToc?.()}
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
                        bookKey={bookId}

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
                settings={
                    <ReaderSettings
                        isOpen={showSettings}
                        onOpenChange={setShowSettings}
                        settings={settings}
                        onSettingsChange={setSettings}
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
        </>
    );
}

export default PdfReader;
