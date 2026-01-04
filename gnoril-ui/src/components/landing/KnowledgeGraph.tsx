import { motion } from "framer-motion";
import KnowledgeGraphScene from "./KnowledgeGraphScene";

export function KnowledgeGraph() {
    return (
        <section id="graph" className="relative h-[800px] flex items-center bg-zinc-50 overflow-hidden border-t border-zinc-200">
            {/* Background Animated Graph (3D) - Full absolute coverage */}
            <div className="absolute inset-0 z-0">
                <KnowledgeGraphScene />
            </div>

            {/* Content overlay - Pointer events none wrapper, auto on children */}
            <div className="container relative z-10 px-4 mx-auto pointer-events-none">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-12 items-center">

                    {/* Text Content - Left Side */}
                    <motion.div
                        initial={{ opacity: 0, x: -20 }}
                        whileInView={{ opacity: 1, x: 0 }}
                        viewport={{ once: true }}
                        transition={{ duration: 0.8 }}
                        className="text-left pointer-events-auto max-w-lg"
                    >
                        <div className="inline-flex items-center justify-center w-12 h-12 rounded-xl bg-blue-100/50 text-blue-600 mb-6 ring-1 ring-blue-200">
                            <NetworkIcon className="w-6 h-6" />
                        </div>

                        <h2 className="text-4xl md:text-5xl font-bold tracking-tight mb-6 text-zinc-900 leading-[1.1]">
                            The Knowledge <br /> Graph Engine
                        </h2>

                        <p className="text-lg text-zinc-600 leading-relaxed mb-8 font-medium">
                            Gnoril doesn't just read words; it understands relationships.
                            Every file you upload is indexed into a personal Knowledge Graph,
                            allowing the AI to synthesize information across your entire library.
                        </p>

                        <div className="inline-block">
                            <div className="flex items-center gap-3 px-4 py-2 rounded-full bg-white/80 backdrop-blur border border-zinc-200 shadow-sm text-sm font-medium text-zinc-700">
                                <div className="w-2 h-2 rounded-full bg-green-500 animate-pulse" />
                                100% Private & Local-First
                            </div>
                        </div>
                    </motion.div>

                    {/* Right Side - Empty to let graph shine, but maybe some interactive hint? */}
                    <div className="hidden md:flex justify-end items-center h-full pointer-events-none">
                        {/* Use this space to perhaps show a 'Interact with me' hint if needed, or leave clean */}
                    </div>
                </div>
            </div>
        </section>
    );
}

function NetworkIcon({ className }: { className?: string }) {
    return (
        <svg
            xmlns="http://www.w3.org/2000/svg"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            className={className}
        >
            <rect x="16" y="16" width="6" height="6" rx="1" />
            <rect x="2" y="16" width="6" height="6" rx="1" />
            <rect x="9" y="2" width="6" height="6" rx="1" />
            <path d="M5 16v-3a1 1 0 0 1 1-1h12a1 1 0 0 1 1 1v3" />
            <path d="M12 12V8" />
        </svg>
    )
}
