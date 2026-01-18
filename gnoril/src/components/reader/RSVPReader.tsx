import { useState, useEffect, useRef } from 'react';
import { Slider } from '@/components/ui/slider';
import { X, Play, Minus, Plus } from 'lucide-react';

interface RSVPReaderProps {
    initialText: string;
    onNextChunk: () => Promise<string | null>;
    onPrevChunk: () => Promise<string | null>;
    onClose: () => void;
    title?: string;
    // Position tracking
    initialWordIndex?: number;
    initialWpm?: number;
    initialFontSize?: number;
    onPositionChange?: (position: { wordIndex: number; wpm: number; fontSize: number }) => void;
}

export function RSVPReader({
    initialText,
    onNextChunk,
    onPrevChunk,
    onClose,
    title,
    initialWordIndex = 0,
    initialWpm = 300,
    initialFontSize = 10,
    onPositionChange
}: RSVPReaderProps) {
    // Settings
    const [wpm, setWpm] = useState(initialWpm);
    const [chunkSize, setChunkSize] = useState(1);
    const [fontSize, setFontSize] = useState(initialFontSize);
    const [showControls, setShowControls] = useState(true);

    // State
    const [isPlaying, setIsPlaying] = useState(false);
    const [words, setWords] = useState<string[]>([]);
    const [currentIndex, setCurrentIndex] = useState(initialWordIndex);
    const [loading, setLoading] = useState(false);
    const [completed, setCompleted] = useState(false);

    const timerRef = useRef<NodeJS.Timeout | null>(null);
    const hideControlsTimer = useRef<NodeJS.Timeout | null>(null);

    // Prepare text - use initialWordIndex only on first load
    const hasInitialized = useRef(false);
    useEffect(() => {
        if (initialText) {
            if (!hasInitialized.current) {
                processText(initialText, initialWordIndex);
                hasInitialized.current = true;
            } else {
                processText(initialText, 0); // Reset to 0 when changing chunks
            }
        }
    }, [initialText]);

    const processText = (text: string, startIndex = 0) => {
        const split = text.split(/\s+/).filter(w => w.length > 0);
        setWords(split);
        // Clamp startIndex to valid range
        setCurrentIndex(Math.min(startIndex, Math.max(0, split.length - 1)));
        setCompleted(false);
    };

    // Calculate adaptive delay using multiplicative factors
    // Formula: Delay = (60000/WPM) × LengthFactor × PunctuationFactor
    const calculateWordDelay = (word: string, baseDelay: number): number => {
        // LengthFactor: 1.0 + (Length - 5) × 0.1
        // Short words (< 5 chars) get slightly faster, long words get slower
        const lengthFactor = 1.0 + (word.length - 5) * 0.1;

        // PunctuationFactor based on ending punctuation
        let punctuationFactor = 1.0;
        const lastChar = word.slice(-1);

        if (['.', '?', '!'].includes(lastChar)) {
            // Sentence-ending: 2x pause
            punctuationFactor = 2.0;
        } else if ([':', ';'].includes(lastChar)) {
            // Strong pause: 1.75x
            punctuationFactor = 1.75;
        } else if ([',', '–', '—', '…'].includes(lastChar)) {
            // Mid-sentence pause: 1.5x
            punctuationFactor = 1.5;
        }

        // Clamp lengthFactor to reasonable bounds (0.5 to 2.0)
        const clampedLengthFactor = Math.max(0.5, Math.min(2.0, lengthFactor));

        return baseDelay * clampedLengthFactor * punctuationFactor;
    };

    // Refs to avoid stale closures in timer callback
    const wordsRef = useRef(words);
    const chunkSizeRef = useRef(chunkSize);
    useEffect(() => { wordsRef.current = words; }, [words]);
    useEffect(() => { chunkSizeRef.current = chunkSize; }, [chunkSize]);

    // Timer Loop - uses setTimeout for adaptive per-word timing
    useEffect(() => {
        if (!isPlaying || loading || completed || words.length === 0) {
            if (timerRef.current) clearTimeout(timerRef.current);
            return;
        }

        const baseDelay = 60000 / wpm;

        const advanceWord = () => {
            setCurrentIndex(prev => {
                const currentWords = wordsRef.current;
                const chunk = chunkSizeRef.current;
                const next = prev + chunk;

                if (next >= currentWords.length) {
                    handleNextChunk();
                    return prev;
                }

                // Schedule next word with adaptive delay based on the NEXT word
                const nextWord = currentWords[next] || '';
                const delay = calculateWordDelay(nextWord, baseDelay);
                timerRef.current = setTimeout(advanceWord, delay);

                return next;
            });
        };

        // Start the timer chain
        const firstWord = words[currentIndex] || '';
        const initialDelay = calculateWordDelay(firstWord, baseDelay);
        timerRef.current = setTimeout(advanceWord, initialDelay);

        return () => {
            if (timerRef.current) clearTimeout(timerRef.current);
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [isPlaying, wpm, loading, completed, words.length]);

    // Auto-hide controls when playing
    useEffect(() => {
        if (isPlaying) {
            hideControlsTimer.current = setTimeout(() => setShowControls(false), 2000);
        } else {
            setShowControls(true);
        }
        return () => {
            if (hideControlsTimer.current) clearTimeout(hideControlsTimer.current);
        };
    }, [isPlaying]);

    // Report position changes (debounced)
    const positionTimeoutRef = useRef<NodeJS.Timeout | null>(null);
    useEffect(() => {
        if (!onPositionChange) return;

        // Debounce position updates to avoid excessive calls
        if (positionTimeoutRef.current) clearTimeout(positionTimeoutRef.current);
        positionTimeoutRef.current = setTimeout(() => {
            onPositionChange({ wordIndex: currentIndex, wpm, fontSize });
        }, 500);

        return () => {
            if (positionTimeoutRef.current) clearTimeout(positionTimeoutRef.current);
        };
    }, [currentIndex, wpm, fontSize, onPositionChange]);

    const handleNextChunk = async () => {
        setIsPlaying(false);
        setLoading(true);
        const nextText = await onNextChunk();
        setLoading(false);

        if (nextText) {
            processText(nextText);
            setIsPlaying(true);
        } else {
            setCompleted(true);
            setIsPlaying(false);
        }
    };

    const handlePrevChunk = async () => {
        setIsPlaying(false);
        setLoading(true);
        const prevText = await onPrevChunk();
        setLoading(false);

        if (prevText) {
            processText(prevText);
        }
    };

    // Keyboard controls
    useEffect(() => {
        const handleKeyDown = (e: KeyboardEvent) => {
            if (e.code === 'Space') {
                e.preventDefault();
                setIsPlaying(p => !p);
            } else if (e.code === 'ArrowLeft') {
                setCurrentIndex(p => Math.max(0, p - 10));
            } else if (e.code === 'ArrowRight') {
                setCurrentIndex(p => Math.min(words.length - 1, p + 10));
            } else if (e.code === 'ArrowUp') {
                e.preventDefault();
                setFontSize(s => Math.min(s + 2, 50));
            } else if (e.code === 'ArrowDown') {
                e.preventDefault();
                setFontSize(s => Math.max(s - 2, 4));
            } else if (e.code === 'Escape') {
                onClose();
            }
        };

        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [words.length]);

    // Spritz-style ORP (Optimal Recognition Point) calculation
    // The ORP is the character where the eye naturally fixates for quickest recognition
    const getORP = (len: number): number => {
        if (len <= 1) return 0;  // 1st char for 1 letter words
        if (len <= 5) return 1;  // 2nd char for 2-5 letter words
        if (len <= 9) return 2;  // 3rd char for 6-9 letter words
        if (len <= 13) return 3; // 4th char for 10-13 letter words
        return 4;                // 5th char for 14+ letter words
    };

    const renderWordWithORP = (word: string) => {
        const orpIndex = getORP(word.length);
        const before = word.slice(0, orpIndex);
        const orp = word[orpIndex] || '';
        const after = word.slice(orpIndex + 1);

        // Calculate offset: move left by (orpIndex + 0.5) characters so ORP centers
        // Using ch units in a monospace font gives us consistent character width
        const offsetCh = orpIndex + 0.5;

        return (
            <span
                className="inline-block whitespace-nowrap font-mono"
                style={{
                    transform: `translateX(calc(-${offsetCh}ch))`,
                }}
            >
                <span className="text-foreground">{before}</span>
                <span className="text-red-500 font-bold">{orp}</span>
                <span className="text-foreground">{after}</span>
            </span>
        );
    };

    const renderWords = () => {
        if (loading) return <span className="text-muted-foreground">Loading...</span>;
        if (completed) return <span className="text-green-500">✓ Done</span>;
        if (words.length === 0) return null;

        // For single word mode, use proper ORP-centered alignment
        if (chunkSize === 1) {
            const word = words[currentIndex];
            if (!word) return null;
            return renderWordWithORP(word);
        }

        // For multiple words, just center them normally
        const currentSlice = words.slice(currentIndex, currentIndex + chunkSize);
        return (
            <span className="inline-block whitespace-nowrap">
                {currentSlice.map((word, i) => (
                    <span key={i} className="text-foreground">
                        {word}{i < currentSlice.length - 1 ? ' ' : ''}
                    </span>
                ))}
            </span>
        );
    };

    const progress = words.length > 0 ? (currentIndex / words.length) * 100 : 0;

    const handleMouseMove = () => {
        setShowControls(true);
        if (hideControlsTimer.current) clearTimeout(hideControlsTimer.current);
        if (isPlaying) {
            hideControlsTimer.current = setTimeout(() => setShowControls(false), 2000);
        }
    };

    return (
        <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-background"
            onClick={() => setIsPlaying(!isPlaying)}
            onMouseMove={handleMouseMove}
        >
            {/* Minimal Progress - just a thin line at the top */}
            <div className="absolute top-0 left-0 right-0 h-0.5 bg-muted">
                <div
                    className="h-full bg-primary/50 transition-all duration-100"
                    style={{ width: `${progress}%` }}
                />
            </div>

            {/* Close Button - minimal, only on hover */}
            <button
                className={`absolute top-4 right-4 p-2 text-muted-foreground hover:text-foreground transition-all ${showControls ? 'opacity-100' : 'opacity-0'}`}
                onClick={(e) => { e.stopPropagation(); onClose(); }}
            >
                <X size={20} />
            </button>

            {/* Main Word Display with Focus Guides */}
            <div className="relative flex flex-col items-center justify-center">
                {/* Top Ruler - fixed at screen center */}
                <div className="w-px h-8 bg-red-500/60 mb-2"></div>

                {/* Word Display Container - uses relative positioning as anchor */}
                <div
                    className="relative select-none"
                    style={{
                        fontSize: `${fontSize}vw`,
                        height: `${fontSize * 1.2}vw`, // Reserve space for the word
                    }}
                >
                    {/* 
                      The word is positioned so its left edge starts at the ruler (center).
                      Then we translate left by (orpIndex + 0.5) characters.
                      Result: the center of the ORP character aligns exactly with the ruler.
                    */}
                    <div
                        className="absolute left-1/2 top-0 whitespace-nowrap"
                        style={{ transform: 'translateX(0)' }} // Anchor point
                    >
                        {renderWords()}
                    </div>
                </div>

                {/* Bottom Ruler - fixed at screen center */}
                <div className="w-px h-8 bg-red-500/60 mt-2"></div>
            </div>

            {/* Play/Pause indicator - ultra minimal */}
            {!isPlaying && words.length > 0 && (
                <div className={`absolute bottom-1/3 pointer-events-none transition-opacity ${showControls ? 'opacity-100' : 'opacity-0'}`}>
                    <Play size={48} className="text-muted-foreground/30" fill="currentColor" />
                </div>
            )}

            {/* Navigation arrows - minimal, sides */}
            <button
                className={`absolute left-4 top-1/2 -translate-y-1/2 p-3 text-muted-foreground/30 hover:text-muted-foreground transition-all ${showControls ? 'opacity-100' : 'opacity-0'}`}
                onClick={(e) => { e.stopPropagation(); handlePrevChunk(); }}
            >
                ←
            </button>
            <button
                className={`absolute right-4 top-1/2 -translate-y-1/2 p-3 text-muted-foreground/30 hover:text-muted-foreground transition-all ${showControls ? 'opacity-100' : 'opacity-0'}`}
                onClick={(e) => { e.stopPropagation(); handleNextChunk(); }}
            >
                →
            </button>

            {/* Bottom Controls - appear on hover/pause, super minimal */}
            <div
                className={`absolute bottom-0 left-0 right-0 p-6 transition-all duration-300 ${showControls ? 'translate-y-0 opacity-100' : 'translate-y-full opacity-0'}`}
                onClick={(e) => e.stopPropagation()}
            >
                <div className="max-w-lg mx-auto space-y-4">
                    {/* Speed Slider */}
                    <div className="flex items-center gap-4">
                        <span className="text-xs text-muted-foreground w-16">{wpm} wpm</span>
                        <Slider
                            value={[wpm]}
                            onValueChange={(v: number[]) => setWpm(v[0])}
                            min={100}
                            max={1000}
                            step={25}
                            className="flex-1"
                        />
                    </div>

                    {/* Font Size */}
                    <div className="flex items-center justify-center gap-4">
                        <button
                            className="p-2 text-muted-foreground hover:text-foreground"
                            onClick={() => setFontSize(s => Math.max(s - 2, 4))}
                        >
                            <Minus size={16} />
                        </button>
                        <span className="text-xs text-muted-foreground">{fontSize}vw</span>
                        <button
                            className="p-2 text-muted-foreground hover:text-foreground"
                            onClick={() => setFontSize(s => Math.min(s + 2, 50))}
                        >
                            <Plus size={16} />
                        </button>
                    </div>

                    {/* Chunk Size */}
                    <div className="flex items-center justify-center gap-2">
                        {[1, 2, 3, 4].map(n => (
                            <button
                                key={n}
                                onClick={() => setChunkSize(n)}
                                className={`w-6 h-6 text-xs rounded ${chunkSize === n ? 'bg-foreground text-background' : 'text-muted-foreground hover:text-foreground'}`}
                            >
                                {n}
                            </button>
                        ))}
                    </div>

                    {/* Keyboard hints */}
                    <p className="text-center text-[10px] text-muted-foreground/50">
                        Space: play/pause · ← →: skip · ↑ ↓: resize · Esc: close
                    </p>
                </div>
            </div>

            {/* Title - subtle, top left */}
            {title && showControls && (
                <div className="absolute top-4 left-4 text-xs text-muted-foreground/50">
                    {title}
                </div>
            )}
        </div>
    );
}
