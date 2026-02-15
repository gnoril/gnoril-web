import { useState, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { HeroVisual } from "./HeroVisual";

const WORDS = ["studying", "reading", "writing", "researching"];

function AnimatedWord() {
    const [index, setIndex] = useState(0);

    useEffect(() => {
        const interval = setInterval(() => {
            setIndex((prev) => (prev + 1) % WORDS.length);
        }, 2500);

        return () => clearInterval(interval);
    }, []);

    return (
        <span className="inline-flex items-center">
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
            {/* Subtle Grid Background */}
            <div className="absolute inset-0 bg-[linear-gradient(to_right,#0000000a_1px,transparent_1px),linear-gradient(to_bottom,#0000000a_1px,transparent_1px)] bg-[size:24px_24px] pointer-events-none" />
            <div className="absolute inset-0 bg-gradient-to-t from-white via-transparent to-white/50 pointer-events-none" />

            <div className="container px-4 text-center z-10 max-w-3xl mx-auto mb-16">
                <motion.div
                    initial={{ opacity: 0, y: 20 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.5 }}
                >
                    <div className="inline-flex items-center rounded-full border border-zinc-200 bg-white px-3 py-1 text-xs font-medium text-zinc-600 mb-12 shadow-sm">
                        <span>v0.1.0 Beta</span>
                    </div>
                    <h1 className="text-5xl md:text-7xl font-bold tracking-tight text-zinc-900 mb-6 flex flex-wrap items-center justify-center gap-x-3">
                        <motion.span layout transition={{ duration: 0.5, ease: "easeInOut" }}>Your AI</motion.span>
                        <AnimatedWord />
                        <motion.span layout transition={{ duration: 0.5, ease: "easeInOut" }} className="w-full md:w-auto">
                            <span className="inline-block bg-gradient-to-br from-zinc-800 via-zinc-500 to-zinc-800 bg-clip-text text-transparent pb-2">Workspace</span>
                        </motion.span>
                    </h1>
                    <p className="text-lg md:text-xl text-zinc-600 max-w-2xl mx-auto mb-16 leading-relaxed">
                        Read, write, research, and remember—all in one place. AI helps you understand deeply and retain what matters.
                    </p>

                    <div className="flex flex-col sm:flex-row items-center justify-center gap-4">
                        {/* Waitlist button removed */}
                    </div>
                </motion.div>
            </div>

            {/* 3D Mockup Container */}
            <HeroVisual />
        </section>
    );
}
