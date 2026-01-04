import { motion, AnimatePresence } from "framer-motion";
import { Button } from "../ui/button";
import { ArrowRight } from "lucide-react";
import { HeroVisual } from "./HeroVisual";
import { useState, useEffect } from "react";

const WORDS = ["Study", "Read", "Research"];

function AnimatedWord() {
    const [index, setIndex] = useState(0);

    useEffect(() => {
        const interval = setInterval(() => {
            setIndex((prev) => (prev + 1) % WORDS.length);
        }, 2500);

        return () => clearInterval(interval);
    }, []);

    return (
        <span className="inline-block align-baseline" style={{ minWidth: '11rem' }}>
            <AnimatePresence mode="wait">
                <motion.span
                    key={WORDS[index]}
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -10 }}
                    transition={{ duration: 0.5, ease: "easeInOut" }}
                    className="inline-block bg-gradient-to-br from-zinc-900 via-zinc-500 to-zinc-900 bg-clip-text text-transparent pb-1"
                >
                    {WORDS[index]}
                </motion.span>
            </AnimatePresence>
        </span>
    );
}

export function Hero() {
    return (
        <section className="relative min-h-screen flex flex-col items-center justify-center pt-48 pb-32 overflow-hidden">

            {/* Content */}
            <div className="container px-4 text-center z-10 max-w-4xl mx-auto mb-16">
                <motion.div
                    initial={{ opacity: 0, y: 20 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.5 }}
                >
                    <div className="inline-flex items-center rounded-full border border-zinc-200 bg-white px-3 py-1 text-xs font-medium text-zinc-600 mb-12 shadow-sm">
                        <span>v0.0.34 Alpha</span>
                    </div>
                    <h1 className="text-5xl md:text-7xl font-bold tracking-tight text-zinc-900 mb-6">
                        <AnimatedWord /> at the <br className="hidden md:block" />
                        <span className="inline-block bg-gradient-to-br from-zinc-800 via-zinc-500 to-zinc-800 bg-clip-text text-transparent pb-2">Speed of Thought.</span>
                    </h1>
                    <p className="text-lg md:text-xl text-zinc-600 max-w-2xl mx-auto mb-16 leading-relaxed">
                        Your knowledge companion, rooted in what you've already learned, growing with every page.
                    </p>

                    <div className="flex flex-col sm:flex-row items-center justify-center gap-4">
                        <Button size="lg" className="h-12 px-8 text-base shadow-lg shadow-zinc-200/50">
                            Start Studying
                            <ArrowRight className="ml-2 h-4 w-4" />
                        </Button>
                        <Button variant="outline" size="lg" className="h-12 px-8 text-base bg-white/50 border-zinc-200 hover:bg-white/80">
                            View Documentation
                        </Button>
                    </div>
                </motion.div>
            </div>

            {/* 3D Mockup Container */}
            <HeroVisual />
        </section>
    );
}
