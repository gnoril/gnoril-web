import { motion } from "framer-motion";
import { Terminal, History, ReplyAll, Sparkles, ChevronRight, Bot } from "lucide-react";
import { WaveDivider } from "./WaveDivider";

export function MemorySection() {
    return (
        <section className="relative min-h-[140vh] flex items-center bg-zinc-950 overflow-hidden pt-32 pb-24">

            {/* Top Wave Divider (Transition from Light Grounded Truth) */}
            <WaveDivider fill="fill-white" position="top" duration={85} delay={-12} direction="right" />

            <div className="container px-4 mx-auto relative z-10">
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-16 items-center">

                    {/* Left: Content */}
                    <div className="max-w-xl">
                        <motion.div
                            initial={{ opacity: 0, y: 20 }}
                            whileInView={{ opacity: 1, y: 0 }}
                            viewport={{ once: true }}
                            transition={{ duration: 0.8 }}
                        >


                            <h2 className="text-4xl md:text-6xl font-bold tracking-tight mb-6 text-white leading-tight">
                                The AI That <br />
                                <span className="text-transparent bg-clip-text bg-gradient-to-r from-zinc-200 to-zinc-500">
                                    Remembers
                                </span>
                            </h2>

                            <p className="text-lg text-zinc-400 leading-relaxed mb-10 font-light">
                                Gnoril doesn't just read—it maintains a persistent memory of your learning trajectory.
                                Connecting dots between what you studied yesterday and what you discovered weeks ago.
                            </p>

                            <div className="space-y-6">
                                <FeatureItem
                                    icon={History}
                                    title="Session Continuity"
                                    desc="Pick up exactly where you left off. The AI remembers your train of thought, open questions, and goals."
                                />
                                <FeatureItem
                                    icon={ReplyAll}
                                    title="Cross-Book Recall"
                                    desc="Ask about a concept from a book you finished weeks ago. Gnoril links ideas across your entire library."
                                />
                                <FeatureItem
                                    icon={Sparkles}
                                    title="Evolution of Thought"
                                    desc="Trace how your understanding has changed over time. Review past summaries and chat logs instantly."
                                />
                            </div>
                        </motion.div>
                    </div>

                    {/* Right: Abstract Visual */}
                    <div className="hidden lg:block relative h-[600px] w-full bg-zinc-900/50 rounded-3xl border border-white/10 overflow-hidden shadow-2xl">
                        {/* Placeholder for a cool memory visualization */}
                        <div className="absolute inset-0 flex items-center justify-center">
                            <div className="relative w-full max-w-sm">
                                {/* Simulated "Memory Stream" items */}
                                <MemoryCard type="query" text="Wait, how did this relate to Stoicism?" time="2 mins ago" active />
                                <MemoryCard type="response" text="Stoicism shares the emphasis on virtue as the sole good..." time="2 mins ago" active />
                                <MemoryCard type="query" text="Summarizing Chapter 4..." time="Yesterday" />
                                <MemoryCard type="query" text="Connecting 'Dune' themes to this..." time="Last Week" />
                            </div>

                            {/* Gradient Fade overlay */}
                            <div className="absolute inset-0 bg-gradient-to-t from-zinc-950 via-transparent to-zinc-950 pointer-events-none" />
                        </div>
                    </div>
                </div>
            </div>

            {/* Bottom Wave Divider (Transition to Light Section) */}
            <WaveDivider fill="fill-zinc-50" position="bottom" duration={95} delay={-25} />
        </section>
    );
}

function FeatureItem({ icon: Icon, title, desc }: { icon: any, title: string, desc: string }) {
    return (
        <div className="flex gap-4">
            <div className="mt-1 bg-zinc-900 p-2 rounded-lg border border-zinc-800 h-fit">
                <Icon className="w-5 h-5 text-zinc-400" />
            </div>
            <div>
                <h3 className="text-white font-semibold mb-1">{title}</h3>
                <p className="text-zinc-500 text-sm leading-relaxed">{desc}</p>
            </div>
        </div>
    )
}

function MemoryCard({ text, time, active, type = 'query' }: { text: string, time: string, active?: boolean, type?: 'query' | 'response' }) {
    const isQuery = type === 'query';

    return (
        <div className={`mb-4 p-4 rounded-xl border transition-all duration-500 ${active
            ? "bg-zinc-800 border-zinc-600 shadow-xl translate-x-4"
            : "bg-zinc-900/80 border-white/5 opacity-50 scale-95"
            }`}>
            <div className="flex justify-between items-start mb-2">
                <div className={`flex items-center gap-2 text-[10px] font-mono uppercase tracking-wider ${active ? "text-white" : "text-zinc-600"}`}>
                    {isQuery ? <ChevronRight className="w-3 h-3 text-zinc-500" /> : <Bot className="w-3 h-3 text-zinc-400" />}
                    {isQuery ? "User Query" : "AI Response"}
                </div>
                <div className="text-[10px] font-mono text-zinc-700">{time}</div>
            </div>
            <p className={`text-sm leading-relaxed ${active ? "text-white" : "text-zinc-500"}`}>
                <span className="opacity-70">{isQuery ? "" : ""}</span>{text}
            </p>
        </div>
    )
}
