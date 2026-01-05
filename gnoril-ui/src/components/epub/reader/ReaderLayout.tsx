
import React, { useCallback, useEffect, useState, useRef } from 'react';

interface ReaderLayoutProps {
    header: React.ReactNode;
    sidebar: React.ReactNode;
    content: React.ReactNode;
    settings: React.ReactNode;
    toc: React.ReactNode;
    externalDialog?: React.ReactNode;

    // Sidebar State
    isSidebarOpen: boolean;
    sidebarWidth: number;
    onSidebarResize: (width: number) => void;

    className?: string;
}

export const ReaderLayout: React.FC<ReaderLayoutProps> = ({
    header,
    sidebar,
    content,
    settings,
    toc,
    externalDialog,
    isSidebarOpen,
    sidebarWidth,
    onSidebarResize,
    className
}) => {
    const containerRef = useRef<HTMLDivElement>(null);
    const [isResizing, setIsResizing] = useState(false);

    const startResizing = useCallback(() => setIsResizing(true), []);
    const stopResizing = useCallback(() => setIsResizing(false), []);

    const resize = useCallback((e: MouseEvent) => {
        if (isResizing && containerRef.current) {
            const containerRect = containerRef.current.getBoundingClientRect();
            const containerWidth = containerRect.width;
            const newWidth = containerRect.right - e.clientX;
            // Min/Max constraints: minimum 31% of container, maximum 60%
            const minWidth = containerWidth * 0.31;
            const maxWidth = containerWidth * 0.6;

            // Clamp value
            const constrainedWidth = Math.max(minWidth, Math.min(newWidth, maxWidth));
            onSidebarResize(constrainedWidth);
        }
    }, [isResizing, onSidebarResize]);

    useEffect(() => {
        if (isResizing) {
            window.addEventListener('mousemove', resize);
            window.addEventListener('mouseup', stopResizing);
        }
        return () => {
            window.removeEventListener('mousemove', resize);
            window.removeEventListener('mouseup', stopResizing);
        };
    }, [isResizing, resize, stopResizing]);

    // Monitor screen constraints to auto-hide sidebar on very short screens (e.g. landscape mobile)
    const [forceHideSidebar, setForceHideSidebar] = useState(false);

    useEffect(() => {
        const checkConstraints = () => {
            const isMobile = window.innerWidth < 1024;
            const isShort = window.innerHeight < 600;
            setForceHideSidebar(isMobile && isShort);
        };

        checkConstraints();
        window.addEventListener('resize', checkConstraints);
        return () => window.removeEventListener('resize', checkConstraints);
    }, []);

    return (
        <div ref={containerRef} className={`reader-container flex flex-col h-screen w-full bg-white overflow-hidden ${className || ''}`}>
            {header}

            <div className={`flex flex-col lg:flex-row flex-1 w-full relative overflow-hidden ${isResizing ? 'select-none pointer-events-none' : ''}`}>
                <div className="flex-1 relative h-full min-w-0 transition-all duration-300">
                    {content}
                </div>

                {isSidebarOpen && !forceHideSidebar && (
                    <div
                        className="
                            transition-all duration-300 border-zinc-200 lg:bg-white
                            
                            /* Mobile: Overlay at bottom, auto height based on content. Transparent to let input float. */
                            absolute bottom-0 left-0 right-0 z-40 
                            w-full h-auto max-h-[85vh]
                            /* Removed border-t and shadow-none for transparent look on mobile */

                            /* Desktop: Static sidebar, full height */
                            lg:static lg:h-full lg:w-[var(--sidebar-width)] 
                            lg:border-t-0 lg:border-l lg:shadow-none
                        "
                        style={{ '--sidebar-width': `${sidebarWidth}px` } as React.CSSProperties}
                    >
                        {/* Drag Handle (Desktop Only) */}
                        <div
                            className="hidden lg:block absolute left-0 top-0 bottom-0 w-1 cursor-ew-resize hover:bg-gray-400/20 active:bg-gray-400/30 transition-colors z-50"
                            onMouseDown={startResizing}
                        />
                        {sidebar}
                    </div>
                )}

                {toc}
            </div>

            {settings}
            {externalDialog}
        </div>
    );
};
