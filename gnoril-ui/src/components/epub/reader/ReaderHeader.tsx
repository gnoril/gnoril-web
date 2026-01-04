
import React from 'react';
import { Button } from "@/components/ui/button";
import { FiX, FiSettings, FiMessageSquare, FiBook } from 'react-icons/fi';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";

interface ReaderHeaderProps {
    title: string;
    subtitle?: string;
    progress?: number;
    coverUrl?: string | null;

    // Actions
    onClose: () => void;
    onToggleSettings: () => void;
    onToggleChat: () => void;
    onToggleTOC?: () => void;
    onTitleClick?: () => void;

    // State
    isChatOpen: boolean;
    isTocOpen?: boolean;

    // Slots
    leftControls?: React.ReactNode;

    className?: string;
}

export const ReaderHeader: React.FC<ReaderHeaderProps> = ({
    title,
    subtitle,
    progress,
    coverUrl,
    onClose,
    onToggleSettings,
    onToggleChat,
    onToggleTOC,
    onTitleClick,
    isChatOpen,
    isTocOpen,
    leftControls,
    className
}) => {
    return (
        <div className={`w-full flex justify-between items-center pt-4 pb-2 shrink-0 z-40 relative bg-white px-3 md:px-4 ${className}`}>

            {/* Left Controls (e.g. Zoom) */}
            <div className="flex items-center gap-2 shrink-0 min-w-[32px] md:min-w-[40px]">
                {leftControls}
            </div>

            {/* Center Info */}
            <div
                className="flex items-center justify-center gap-2 md:gap-3 select-none cursor-pointer hover:opacity-80 transition-opacity flex-1 min-w-0 mx-1 md:mx-2"
                onClick={onTitleClick}
                title="View Book Details"
            >
                {coverUrl && (
                    <img
                        src={coverUrl}
                        alt="Cover"
                        className="h-8 w-auto md:h-10 rounded shadow-sm opacity-90 object-cover border border-border hidden sm:block"
                    />
                )}
                <div className="flex flex-col items-center justify-center min-w-0">
                    <h1 className="text-xs md:text-sm font-medium text-foreground truncate max-w-full leading-tight text-center">
                        {title}
                    </h1>
                    <div
                        className="flex items-center justify-center gap-2 w-full mt-0.5 md:mt-1 cursor-pointer hover:text-foreground/80 transition-colors"
                        onClick={(e) => {
                            if (onToggleTOC) {
                                e.stopPropagation();
                                onToggleTOC();
                            }
                        }}
                    >
                        <span className="text-[10px] md:text-xs text-foreground truncate font-light">
                            {subtitle || 'Table of Contents'}
                        </span>
                        {progress !== undefined && progress > 0 && (
                            <span className="text-foreground font-mono text-[9px] md:text-[10px] shrink-0">{progress}%</span>
                        )}
                    </div>
                </div>
            </div>

            {/* Right Controls */}
            <div className="flex items-center gap-1 md:gap-2 shrink-0">
                <TooltipProvider>
                    <Tooltip>
                        <TooltipTrigger asChild>
                            <Button
                                variant="ghost"
                                size="icon"
                                onClick={onToggleChat}
                                className={`h-8 w-8 md:h-10 md:w-10 border border-zinc-200 hover:bg-zinc-100 ${isChatOpen ? 'bg-zinc-900 text-white' : 'bg-white'}`}
                            >
                                <FiMessageSquare className="w-4 h-4 md:w-5 md:h-5" />
                            </Button>
                        </TooltipTrigger>
                        <TooltipContent><p>Toggle Chat</p></TooltipContent>
                    </Tooltip>
                </TooltipProvider>

                <TooltipProvider>
                    <Tooltip>
                        <TooltipTrigger asChild>
                            <Button
                                variant="ghost"
                                size="icon"
                                onClick={onToggleTOC}
                                className={`h-8 w-8 md:h-10 md:w-10 border border-zinc-200 hover:bg-zinc-100 ${isTocOpen ? 'bg-zinc-900 text-white' : 'bg-white transition-colors'}`}
                            >
                                <FiBook className="w-4 h-4 md:w-5 md:h-5" />
                            </Button>
                        </TooltipTrigger>
                        <TooltipContent><p>Table of Contents</p></TooltipContent>
                    </Tooltip>
                </TooltipProvider>

                <TooltipProvider>
                    <Tooltip>
                        <TooltipTrigger asChild>
                            <Button variant="ghost" size="icon" onClick={onToggleSettings} className="h-8 w-8 md:h-10 md:w-10 bg-white border border-zinc-200 hover:bg-zinc-100">
                                <FiSettings className="w-4 h-4 md:w-5 md:h-5" />
                            </Button>
                        </TooltipTrigger>
                        <TooltipContent><p>Appearance Settings</p></TooltipContent>
                    </Tooltip>
                </TooltipProvider>
            </div>
        </div>
    );
};
