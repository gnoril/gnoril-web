import { motion } from "framer-motion";
import KnowledgeGraphScene from "./KnowledgeGraphScene";
import { WaveDivider } from "./WaveDivider";

export function KnowledgeGraph() {
    return (
        <section id="graph" className="relative min-h-[120vh] flex items-center bg-zinc-950 overflow-hidden">
            {/* Top Wave Divider (Transition from Hero) */}
            <div className="absolute top-0 left-0 right-0 z-20 -translate-y-[1px]">
                <svg
                    viewBox="0 0 1440 120"
                    fill="none"
                    xmlns="http://www.w3.org/2000/svg"
                    preserveAspectRatio="none"
                    className="w-full h-[80px] md:h-[120px] rotate-180"
                >
                    <path
                        d="M0 0L48 8.875C96 17.75 192 35.5 288 44.375C384 53.25 480 53.25 576 44.375C672 35.5 768 17.75 864 17.75C960 17.75 1056 35.5 1152 44.375C1248 53.25 1344 53.25 1392 53.25H1440V120H1392C1344 120 1248 120 1152 120C1056 120 960 120 864 120C768 120 672 120 576 120C480 120 384 120 288 120C192 120 96 120 48 120H0V0Z"
                        className="fill-zinc-50" // Matches Hero background (assuming white/zinc-50)
                    />
                </svg>
            </div>
            {/* Background Animated Graph (3D) - Full absolute coverage */}
            <div className="absolute inset-0 z-0 pointer-events-none">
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

                        <h2 className="text-4xl md:text-6xl font-bold tracking-tight mb-6 text-white leading-[1.1]">
                            The Knowledge <br />
                            <span className="text-transparent bg-clip-text bg-gradient-to-r from-zinc-200 to-zinc-500">
                                Graph Engine
                            </span>
                        </h2>

                        <p className="text-lg text-zinc-400 leading-relaxed mb-8 font-medium">
                            Gnoril doesn't just read words; it understands relationships.
                            Every file you upload is indexed into a personal Knowledge Graph,
                            allowing the AI to synthesize information across your entire library.
                        </p>

                        <div className="inline-block">
                            <div className="flex items-center gap-3 px-4 py-2 rounded-full bg-white/5 backdrop-blur border border-white/10 shadow-sm text-sm font-medium text-zinc-300">
                                <div className="w-2 h-2 rounded-full bg-green-500 animate-pulse" />
                                <span className="font-mono text-xs uppercase tracking-tighter">100% Private</span>
                            </div>
                        </div>
                    </motion.div>

                    {/* Right Side - Empty to let graph shine, but maybe some interactive hint? */}
                    <div className="hidden md:flex justify-end items-center h-full pointer-events-none">
                        {/* Use this space to perhaps show a 'Interact with me' hint if needed, or leave clean */}
                    </div>
                </div>
            </div>
            {/* Bottom Wave Divider */}
            <WaveDivider fill="fill-white" position="bottom" duration={75} delay={-5} />
        </section>
    );
}
