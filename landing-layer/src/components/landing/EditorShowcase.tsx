import { useState, useEffect } from "react";
import { motion } from "framer-motion";
import { FileText, Cpu, Code2 } from "lucide-react";

const TYPING_TEXT = `## Analysis of "Deep Work"

The concept of Deep Work is essential for modern productivity.
As Cal Newport suggests, we must master hard things quickly.

> "To produce at your peak level you need to work for extended periods with full concentration."

Let's visualize the workflow:

\`\`\`mermaid
graph LR
  A[Distraction] -->|Eliminate| B(Focus)
  B --> C{Deep Work}
  C -->|Result| D[High Value Output]
\`\`\`
`;

export function EditorShowcase() {
    const [text, setText] = useState("");
    const [showDiagram, setShowDiagram] = useState(false);

    useEffect(() => {
        let i = 0;
        const interval = setInterval(() => {
            setText(TYPING_TEXT.slice(0, i));
            i++;
            if (i > TYPING_TEXT.length) {
                clearInterval(interval);
                setShowDiagram(true);
            }
        }, 30);
        return () => clearInterval(interval);
    }, []);

    return (
        <section id="editor" className="py-24 bg-zinc-50 border-y border-zinc-200 overflow-hidden">
            <div className="container px-4 mx-auto max-w-6xl">
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-12 items-center">

                    {/* Text Content */}
                    <div className="space-y-8">
                        <h2 className="text-3xl md:text-5xl font-bold tracking-tight text-zinc-900 leading-tight">
                            More Than Just Notes. <br />
                            <span className="text-zinc-400">An Editor That Thinks.</span>
                        </h2>
                        <p className="text-lg text-zinc-600 leading-relaxed">
                            A Markdown editor that thinks with you. Diagram complex ideas with Mermaid,
                            visualize data, and let the Agent draft using your library as source material.
                        </p>

                        <div className="space-y-4">
                            <FeatureItem icon={Cpu} title="Agentic Co-authoring" desc="Press ++ to let AI finish your thought based on your readings." />
                            <FeatureItem icon={FileText} title="Live Diagrams" desc="Type Mermaid.js code and see flowcharts instantly." />
                            <FeatureItem icon={Code2} title="Smart Syntax" desc="Code retrieval and execution within your study notes." />
                        </div>
                    </div>

                    {/* Editor Mockup */}
                    <motion.div
                        initial={{ opacity: 0, scale: 0.95 }}
                        whileInView={{ opacity: 1, scale: 1 }}
                        viewport={{ once: true }}
                        className="rounded-xl bg-white border border-zinc-200 shadow-2xl overflow-hidden ring-1 ring-zinc-900/5 h-[500px] flex flex-col"
                    >
                        <div className="h-10 bg-zinc-50 border-b border-zinc-100 flex items-center px-4 justify-between">
                            <div className="flex gap-1.5">
                                <div className="w-3 h-3 rounded-full bg-zinc-300/50" />
                                <div className="w-3 h-3 rounded-full bg-zinc-300/50" />
                            </div>
                            <span className="text-xs font-mono text-zinc-400">deep_work_notes.md</span>
                            <div className="w-4" />
                        </div>

                        <div className="flex-1 p-6 font-mono text-sm overflow-hidden relative">
                            <div className="whitespace-pre-wrap text-zinc-700">
                                {text}
                                <motion.span
                                    animate={{ opacity: [1, 0] }}
                                    transition={{ repeat: Infinity, duration: 0.8 }}
                                    className="inline-block w-2 h-4 bg-zinc-900 ml-1 align-middle"
                                />
                            </div>

                            {/* Diagram Overlay */}
                            {showDiagram && (
                                <motion.div
                                    initial={{ opacity: 0, y: 10 }}
                                    animate={{ opacity: 1, y: 0 }}
                                    className="mt-6 p-4 border border-zinc-100 rounded-lg bg-zinc-50/50"
                                >
                                    <div className="flex flex-col items-center gap-4 py-4">
                                        {/* Simplified CSS Flowchart representation */}
                                        <div className="flex items-center gap-2">
                                            <div className="bg-white border border-zinc-300 px-3 py-1 rounded shadow-sm text-xs">Distraction</div>
                                            <div className="h-px w-8 bg-zinc-300" />
                                            <div className="bg-white border border-zinc-800 px-3 py-1 rounded shadow-sm text-xs font-semibold text-zinc-800">Focus</div>
                                        </div>
                                        <div className="h-6 w-px bg-zinc-300" />
                                        <div className="bg-blue-50 border border-blue-200 text-blue-800 px-4 py-2 rounded-md shadow-sm text-xs font-bold">
                                            Deep Work
                                        </div>
                                        <div className="h-6 w-px bg-zinc-300" />
                                        <div className="bg-green-50 border border-green-200 text-green-800 px-3 py-1 rounded shadow-sm text-xs">
                                            High Value Output
                                        </div>
                                    </div>
                                </motion.div>
                            )}
                        </div>
                    </motion.div>

                </div>
            </div>
        </section>
    );
}

function FeatureItem({ icon: Icon, title, desc }: { icon: any, title: string, desc: string }) {
    return (
        <div className="flex items-start gap-4 p-4 rounded-lg bg-white border border-zinc-100 shadow-sm hover:border-zinc-200 transition-colors">
            <div className="p-2 bg-zinc-50 rounded-md text-zinc-700">
                <Icon size={20} />
            </div>
            <div>
                <h4 className="font-medium text-zinc-900 text-sm">{title}</h4>
                <p className="text-sm text-zinc-500 mt-1">{desc}</p>
            </div>
        </div>
    )
}
