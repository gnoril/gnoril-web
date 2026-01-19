import { motion } from "framer-motion";
import { FileText, ShieldCheck, SearchCode } from "lucide-react";

export function FactCheckingSection() {
    return (
        <section className="relative min-h-[80vh] flex items-center bg-white overflow-hidden py-24">

            <div className="container px-4 mx-auto relative z-10 pt-16">
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-16 items-center">

                    {/* Left: Content */}
                    <div className="max-w-xl order-2 lg:order-1">
                        <motion.div
                            initial={{ opacity: 0, y: 20 }}
                            whileInView={{ opacity: 1, y: 0 }}
                            viewport={{ once: true }}
                            transition={{ duration: 0.8 }}
                        >


                            <h2 className="text-4xl md:text-6xl font-bold tracking-tight mb-6 text-zinc-900 leading-tight">
                                Fact Check, <br />
                                <span className="text-transparent bg-clip-text bg-gradient-to-r from-zinc-700 to-zinc-400">
                                    Your Writing.
                                </span>
                            </h2>

                            <p className="text-lg text-zinc-600 leading-relaxed mb-10 font-normal">
                                Turn your notes into a dialogue with the truth. Gnoril scans every sentence you draft,
                                linking your insights to the source material to prevent accidental misinterpretations.
                            </p>

                            <div className="space-y-6">
                                <FeatureItem
                                    icon={ShieldCheck}
                                    title="Verified Insights"
                                    desc="Gnoril flags claims in your notes that drift from the source material, ensuring your arguments remain grounded in evidence."
                                />
                                <FeatureItem
                                    icon={SearchCode}
                                    title="Real-time Anchoring"
                                    desc="As you type, the system automatically identifies relevant chapters and paragraphs, providing instant context for your draft."
                                />
                                <FeatureItem
                                    icon={FileText}
                                    title="Note Integrity"
                                    desc="Submit work with total confidence. Every bullet point and summary is cross-referenced against your library for bulletproof accuracy."
                                />
                            </div>
                        </motion.div>
                    </div>

                    {/* Right: Abstract Visual - Citation Flow */}
                    <div className="order-1 lg:order-2 relative h-[500px] w-full flex flex-col justify-center items-center">

                        {/* Mock Chat Bubble (Now a user node) */}
                        <motion.div
                            initial={{ opacity: 0, x: 20 }}
                            whileInView={{ opacity: 1, x: 0 }}
                            viewport={{ once: true }}
                            transition={{ delay: 0.2 }}
                            className="bg-zinc-50 border border-zinc-200 p-6 rounded-2xl w-full max-w-md shadow-xl relative z-10 mb-8"
                        >
                            <div className="flex items-center justify-between mb-4 border-b border-zinc-100 pb-4">
                                <div className="flex items-center gap-3">
                                    <div className="w-2 h-2 rounded-full bg-blue-500 animate-pulse" />
                                    <span className="text-[10px] font-mono text-zinc-400 tracking-tighter uppercase">NOTE_VERIFIED_v1.0</span>
                                </div>
                                <div className="flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-blue-50 border border-blue-100">
                                    <ShieldCheck className="w-3 h-3 text-blue-500" />
                                    <span className="text-[9px] font-bold text-blue-600 uppercase tracking-tight">Verified</span>
                                </div>
                            </div>
                            <p className="text-zinc-600 leading-relaxed text-sm">
                                <span className="text-zinc-900 font-medium">Existentialism primarily emphasizes individual freedom</span> and the responsibility that comes with it. Sartre argues that existence precedes essence <span className="inline-flex items-center justify-center px-1.5 py-0.5 rounded text-[10px] font-mono font-bold bg-zinc-900 text-white mx-1 cursor-pointer shadow-sm hover:bg-zinc-700 transition-colors">1</span>, meaning we define ourselves through our actions.
                            </p>
                        </motion.div>

                        {/* Connecting Line (Visual only) */}
                        <div className="w-0.5 h-12 bg-gradient-to-b from-zinc-300 to-zinc-400" />

                        {/* Mock Source Card */}
                        <motion.div
                            initial={{ opacity: 0, x: -20 }}
                            whileInView={{ opacity: 1, x: 0 }}
                            viewport={{ once: true }}
                            transition={{ delay: 0.4 }}
                            className="bg-white text-zinc-900 p-6 rounded-2xl w-full max-w-md shadow-2xl relative z-10 border border-zinc-200 ring-4 ring-zinc-50"
                        >
                            <div className="flex justify-between items-center mb-3">
                                <span className="text-[10px] font-mono font-bold text-zinc-500 uppercase tracking-widest flex items-center gap-2">
                                    <FileText className="w-3 h-3" />
                                    src/philosophy/existentialism.pdf
                                </span>
                                <span className="text-[10px] px-2 py-1 bg-zinc-100 rounded font-mono text-zinc-600">L42-45</span>
                            </div>
                            <p className="font-serif text-sm leading-relaxed opacity-80">
                                "...what do we mean by saying that <span className="bg-zinc-200/80 px-1 rounded mx-0.5">existence precedes essence</span>? We mean that man first of all exists, encounters himself, surges up in the world – and defines himself afterwards."
                            </p>
                        </motion.div>

                    </div>
                </div>
            </div>
        </section>
    );
}

function FeatureItem({ icon: Icon, title, desc }: { icon: any, title: string, desc: string }) {
    return (
        <div className="flex gap-4">
            <div className="mt-1 bg-white p-2 rounded-lg border border-zinc-200 h-fit shadow-sm">
                <Icon className="w-5 h-5 text-zinc-600" />
            </div>
            <div>
                <h3 className="text-zinc-900 font-semibold mb-1">{title}</h3>
                <p className="text-zinc-500 text-sm leading-relaxed">{desc}</p>
            </div>
        </div>
    )
}
