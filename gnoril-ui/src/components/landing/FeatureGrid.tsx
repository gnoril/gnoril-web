import { motion } from "framer-motion";
import { AtSign, Hash, Link as LinkIcon, StickyNote } from "lucide-react";

const features = [
    {
        key: "@",
        icon: AtSign,
        title: "Precise Citation",
        desc: "Instantly reference specific lines for clarification. Show text being highlighted in Yellow/Green/Red.",
        color: "text-amber-600 bg-amber-50 border-amber-200",
    },
    {
        key: "#",
        icon: Hash,
        title: "Structure Navigation",
        desc: "Jump to chapters or sections instantly within the chat context.",
        color: "text-blue-600 bg-blue-50 border-blue-200",
    },
    {
        key: "&",
        icon: LinkIcon,
        title: "The Knowledge Graph",
        desc: "Connect a concept in Book A to a counter-argument in Book B. Building a web of understanding.",
        color: "text-purple-600 bg-purple-50 border-purple-200",
    },
    {
        key: "%",
        icon: StickyNote,
        title: "Contextual Memory",
        desc: "Reference your own scribbled notes and ideas as first-class citizens in the AI conversation.",
        color: "text-emerald-600 bg-emerald-50 border-emerald-200",
    },
];

export function FeatureGrid() {
    return (
        <section id="features" className="py-24 bg-white relative">
            <div className="container px-4 mx-auto max-w-6xl">
                <div className="text-center mb-16">
                    <h2 className="text-3xl md:text-5xl font-bold tracking-tight mb-4 text-zinc-900">
                        The Semantic Workflow
                    </h2>
                    <p className="text-zinc-500 max-w-2xl mx-auto text-lg">
                        Gnoril turns your keyboard into a control center for your knowledge.
                        Use semantic triggers to direct the AI's attention.
                    </p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
                    {features.map((feat, i) => (
                        <motion.div
                            key={feat.key}
                            initial={{ opacity: 0, y: 20 }}
                            whileInView={{ opacity: 1, y: 0 }}
                            viewport={{ once: true }}
                            transition={{ delay: i * 0.1 }}
                            whileHover={{ y: -5 }}
                            className="group relative p-6 rounded-2xl border border-zinc-100 bg-zinc-50/50 hover:bg-white hover:shadow-xl hover:shadow-zinc-200/50 hover:border-zinc-200 transition-all duration-300"
                        >
                            <div className={`w-12 h-12 rounded-xl flex items-center justify-center text-xl font-mono mb-4 border ${feat.color}`}>
                                {feat.key}
                            </div>

                            <h3 className="text-lg font-semibold text-zinc-900 mb-2 flex items-center gap-2">
                                {feat.title}
                            </h3>

                            <p className="text-sm text-zinc-500 leading-relaxed">
                                {feat.desc}
                            </p>

                            {/* Decorative key hint at bottom */}
                            <div className="absolute bottom-4 right-4 opacity-0 group-hover:opacity-100 transition-opacity">
                                <kbd className="px-2 py-1 rounded bg-white border border-zinc-200 text-[10px] font-mono text-zinc-400 shadow-sm">
                                    {feat.key}
                                </kbd>
                            </div>
                        </motion.div>
                    ))}
                </div>
            </div>
        </section>
    );
}
