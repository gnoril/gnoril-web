
import { motion } from "framer-motion";
import { useState, useEffect } from "react";
import EpubReader from "@/components/epub/EpubReader";
import { useBookStore } from "@/stores";


export function HeroVisual() {
    const [epubData, setEpubData] = useState<ArrayBuffer | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [isReaderReady, setIsReaderReady] = useState(false);

    // Lock scroll during EPUB initialization to prevent focus-triggered scrolling
    useEffect(() => {
        if (epubData && !isReaderReady) {
            // Lock body scroll while epub.js initializes
            const originalOverflow = document.body.style.overflow;
            const originalHtmlOverflow = document.documentElement.style.overflow;
            document.body.style.overflow = 'hidden';
            document.documentElement.style.overflow = 'hidden';

            // Unlock after epub.js has had time to initialize and focus
            const timer = setTimeout(() => {
                document.body.style.overflow = originalOverflow;
                document.documentElement.style.overflow = originalHtmlOverflow;
                setIsReaderReady(true);
            }, 500);

            return () => {
                clearTimeout(timer);
                document.body.style.overflow = originalOverflow;
                document.documentElement.style.overflow = originalHtmlOverflow;
            };
        }
    }, [epubData, isReaderReady]);

    // Load the demo EPUB on mount
    useEffect(() => {
        // Pre-populate annotations for demo
        const { addAnnotation, getAnnotations } = useBookStore.getState();
        const demoBookId = "demo-wizard-of-oz";

        // Only add if not already present (checking just one to be safe)
        const existing = getAnnotations(demoBookId);
        if (existing.length === 0) {
            // Dorothy (Text Gold)
            addAnnotation(demoBookId, {
                cfiRange: 'epubcfi(/6/10!/4/2[pgepubid00005]/4,/1:59,/1:66)',
                type: 'highlight',
                style: 'text' as any,
                color: 'rgba(255, 220, 120, 0.85)',
                text: 'Dorothy',
                chapter: 'Chapter I'
            });

            // Strange People (Underline Sage)
            addAnnotation(demoBookId, {
                cfiRange: 'epubcfi(/6/10!/4/2[pgepubid00005]/10,/1:70,/1:149)',
                type: 'highlight',
                style: 'underline',
                color: 'rgba(180, 220, 180, 0.85)',
                text: 'she\nnoticed coming toward her a group of the queerest people she had ever seen.',
                chapter: 'Chapter II'
            });

            // Uncle Henry (Text Rose)
            addAnnotation(demoBookId, {
                cfiRange: 'epubcfi(/6/10!/4/2[pgepubid00005]/12,/1:591,/1:602)',
                type: 'highlight',
                style: 'text' as any,
                color: 'rgba(220, 180, 210, 0.85)',
                text: 'Uncle Henry',
                chapter: 'Chapter I'
            });

            // Banks of Flowers (Background Gold)
            addAnnotation(demoBookId, {
                cfiRange: 'epubcfi(/6/10!/4/2[pgepubid00005]/8,/1:213,/1:344)',
                type: 'highlight',
                style: 'background',
                color: 'rgba(255, 220, 120, 0.85)',
                text: 'Banks of\ngorgeous flowers were on every hand, and the birds with rare and brilliant plumage\nsang and fluttered in the trees and bushes.',
                chapter: 'Chapter II'
            });

            // Toto (Background Blue)
            addAnnotation(demoBookId, {
                cfiRange: 'epubcfi(/6/10!/4/2[pgepubid00005]/4,/1:453,/1:457)',
                type: 'highlight',
                style: 'background',
                color: 'rgba(180, 200, 240, 0.85)',
                text: 'Toto',
                chapter: 'Chapter I'
            });
        }

        fetch('/pg55-images-3.epub')
            .then(response => {
                if (!response.ok) throw new Error('Failed to load EPUB');
                return response.arrayBuffer();
            })
            .then(data => {
                setEpubData(data);
                setLoading(false);
            })
            .catch(err => {
                console.error('Error loading EPUB:', err);
                setError(err.message);
                setLoading(false);
            });
    }, []);


    return (
        <motion.div
            initial={{ opacity: 0, y: 40, rotateX: 10 }}
            animate={{ opacity: 1, y: 0, rotateX: 0 }}
            transition={{ delay: 0.2, duration: 0.8, ease: "easeOut" }}
            className="relative w-full max-w-[98%] xl:max-w-7xl mx-auto px-2 md:px-0"
        >
            {/* Main Window Container - overscroll-contain prevents scroll propagation */}
            <div
                className="relative h-[85vh] md:h-[900px] min-h-[500px] rounded-xl bg-white dark:bg-zinc-900 overflow-hidden flex flex-col shadow-2xl"
                style={{ overscrollBehavior: 'contain' }}
                onFocus={(e) => {
                    // Prevent focus events from scrolling the page
                    e.stopPropagation();
                }}
            >
                {loading && (
                    <div className="flex items-center justify-center h-full">
                        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary"></div>
                    </div>
                )}

                {error && (
                    <div className="flex items-center justify-center h-full text-destructive">
                        <p>Failed to load demo: {error}</p>
                    </div>
                )}

                {epubData && (
                    <EpubReader
                        data={epubData}
                        bookId="demo-wizard-of-oz"
                        onClose={() => console.log('Close clicked - demo mode')}
                    />
                )}
            </div>

            {/* Ambient Glow Effects */}

        </motion.div>
    );
}

export default HeroVisual;
