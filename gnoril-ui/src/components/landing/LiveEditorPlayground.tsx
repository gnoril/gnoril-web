import { useRef, useState, useEffect, useCallback } from 'react';
import { motion, useInView } from 'framer-motion';
import { EditorContent, useEditor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { Markdown } from 'tiptap-markdown';
import CodeBlockLowlight from '@tiptap/extension-code-block-lowlight';
import { common, createLowlight } from 'lowlight';
import { MermaidExtension } from './demo/extensions/MermaidExtension';
import { ChartExtension } from './demo/extensions/ChartExtension';
import { InlineMath, BlockMath, migrateMathStrings } from '@tiptap/extension-mathematics';
import {
    Network,
    Code2,
    Sigma,
    FileText,
    BarChart3,
    AtSign,
    Sparkles
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

interface FeatureSection {
    id: string;
    label: string;
    icon: LucideIcon;
    color: string;
    bgColor: string;
    borderColor: string;
    gradient: string;
    description: string;
    content: string;
}

const FEATURES: FeatureSection[] = [
    {
        id: 'mermaid',
        label: 'Mermaid Diagrams',
        icon: Network,
        color: 'text-zinc-900',
        bgColor: 'bg-zinc-100',
        borderColor: 'border-zinc-300',
        gradient: 'from-zinc-400 to-zinc-600',
        description: 'Ask for flowcharts, get instant diagrams. Complex workflows become clear with simple text syntax.',
        content: `## Visual Thinking

Complexity requires visualization. With Mermaid diagrams, you can express complex relationships in simple text.

<mermaid-diagram code="graph TD; A[Idea] -->|Process| B(Draft); B --> C{Review}; C -- Approved --> D[Publish]; C -- Needs Work --> B"></mermaid-diagram>

Diagrams are rendered instantly as you type.
`
    },
    {
        id: 'code',
        label: 'Smart Code Blocks',
        icon: Code2,
        color: 'text-zinc-900',
        bgColor: 'bg-zinc-100',
        borderColor: 'border-zinc-300',
        gradient: 'from-zinc-400 to-zinc-600',
        description: 'Get help formatting and explaining code. Intelligent syntax highlighting for 100+ languages.',
        content: `## Algorithms in Context

We can describe the logic and then show it.

The editor understands code structure and provides syntax highlighting for 100+ languages.

\`\`\`python
def optimize_workflow(tasks):
    priority = sorted(tasks, key=lambda x: x.urgency)
    return priority[:5]
\`\`\`
`
    },
    {
        id: 'math',
        label: 'Mathematical Notation',
        icon: Sigma,
        color: 'text-zinc-900',
        bgColor: 'bg-zinc-100',
        borderColor: 'border-zinc-300',
        gradient: 'from-zinc-400 to-zinc-600',
        description: 'Request equations in plain text, see them beautifully rendered. Professional LaTeX typesetting.',
        content: `## The Language of the Universe

Einstein's famous equation **E = mc²** changed physics forever.

Euler's identity—the most beautiful equation:

$e^{i\\pi} + 1 = 0$

Type LaTeX between dollar signs for instant rendering.
`
    },
    {
        id: 'markdown',
        label: 'Rich Markdown',
        icon: FileText,
        color: 'text-zinc-900',
        bgColor: 'bg-zinc-100',
        borderColor: 'border-zinc-300',
        gradient: 'from-zinc-400 to-zinc-600',
        description: 'Let it draft structure while you focus on ideas. A writing experience that adapts to your needs.',
        content: `## The Art of Note Taking

> "Notes are the building blocks of knowledge."

We support all standard **Markdown** features:

- Task lists
- Nested items  
- *Italic* and **Bold** typography
- Tables and quotes
`
    },
    {
        id: 'charts',
        label: 'Interactive Charts',
        icon: BarChart3,
        color: 'text-zinc-900',
        bgColor: 'bg-zinc-100',
        borderColor: 'border-zinc-300',
        gradient: 'from-zinc-400 to-zinc-600',
        description: 'Generate charts from your data instantly. Beautiful, interactive visualizations in your notes.',
        content: `## Data Visualization

Turn your data into insights with interactive charts.

<chart-diagram config='{"type":"bar","data":{"labels":["Jan","Feb","Mar","Apr","May"],"datasets":[{"label":"Revenue","data":[65,59,80,81,56],"backgroundColor":["rgba(99,102,241,0.5)","rgba(168,85,247,0.5)","rgba(236,72,153,0.5)","rgba(59,130,246,0.5)","rgba(16,185,129,0.5)"]}]}}'></chart-diagram>

Supports bar, line, pie, radar, and more.
`
    },
    {
        id: 'semantic',
        label: 'Smart References',
        icon: AtSign,
        color: 'text-zinc-900',
        bgColor: 'bg-zinc-100',
        borderColor: 'border-zinc-300',
        gradient: 'from-zinc-400 to-zinc-600',
        description: 'Direct the AI\'s attention with simple keyboard triggers.',
        content: `## Control the Context

Use contextual triggers to reference specific content:

- **@** — Reference your highlights  
- **#** — Jump to chapters
- **%** — Link to your notes
- **&** — Cross-reference other books

Type a trigger and search instantly. The AI knows exactly what you're referring to.
`
    }
];

const lowlight = createLowlight(common);

// Streaming Tiptap editor component
function StreamingEditor({ content, isInView }: { content: string; isInView: boolean }) {
    const [hasStarted, setHasStarted] = useState(false);
    const charIndexRef = useRef(0);
    const intervalRef = useRef<NodeJS.Timeout | null>(null);

    const editor = useEditor({
        extensions: [
            StarterKit.configure({
                codeBlock: false,
            }),
            Markdown.configure({
                html: true,
                transformPastedText: true,
                transformCopiedText: true,
            }),
            CodeBlockLowlight.configure({ lowlight }),
            MermaidExtension,
            ChartExtension,
            InlineMath.configure({
                katexOptions: { throwOnError: false, strict: false },
            }),
            BlockMath.configure({
                katexOptions: { throwOnError: false, strict: false },
            }),
        ],
        content: '',
        editable: true,
        editorProps: {
            attributes: {
                class: 'rich-text prose prose-zinc max-w-none p-6 min-h-[300px] focus:outline-none [&_h1]:text-3xl [&_h1]:font-bold [&_h1]:mb-4 [&_h2]:text-2xl [&_h2]:font-semibold [&_h2]:mb-3 [&_h3]:text-xl [&_h3]:font-medium [&_h3]:mb-2',
            },
        },
    });

    const streamContent = useCallback(() => {
        if (!editor || charIndexRef.current > content.length) {
            if (intervalRef.current) clearInterval(intervalRef.current);
            return;
        }

        // Get current chunk (stream by words/tokens for LLM-like effect)
        const currentPos = charIndexRef.current;
        let nextPos = currentPos + 3; // 3 chars at a time

        // Try to break at word boundaries for more natural streaming
        const nextSpace = content.indexOf(' ', nextPos);
        const nextNewline = content.indexOf('\n', nextPos);
        if (nextSpace > 0 && nextSpace < nextPos + 10) {
            nextPos = nextSpace + 1;
        } else if (nextNewline > 0 && nextNewline < nextPos + 10) {
            nextPos = nextNewline + 1;
        }

        charIndexRef.current = nextPos;
        const currentContent = content.slice(0, nextPos);

        editor.commands.setContent(currentContent);

        // Migrate math strings when streaming is complete
        if (charIndexRef.current >= content.length) {
            migrateMathStrings(editor);
        }
    }, [editor, content]);

    useEffect(() => {
        if (isInView && !hasStarted && editor) {
            setHasStarted(true);
            charIndexRef.current = 0;

            // Small delay before starting
            setTimeout(() => {
                intervalRef.current = setInterval(() => {
                    streamContent();
                }, 25); // 25ms per chunk for smooth streaming
            }, 300);
        }

        return () => {
            if (intervalRef.current) clearInterval(intervalRef.current);
        };
    }, [isInView, hasStarted, editor, streamContent]);

    if (!editor) return null;

    return (
        <div className="relative">
            {/* Visual Toolbar */}
            <div className="flex items-center gap-1 px-4 py-2 bg-zinc-50 border-b border-zinc-200">
                <div className="flex items-center gap-0.5">
                    <button className="p-1.5 text-zinc-500 hover:bg-zinc-100 rounded transition-colors">
                        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 12h8M6 8h12M6 16h12" /></svg>
                    </button>
                    <button className="p-1.5 text-zinc-500 hover:bg-zinc-100 rounded transition-colors font-bold text-sm">B</button>
                    <button className="p-1.5 text-zinc-500 hover:bg-zinc-100 rounded transition-colors italic text-sm">I</button>
                    <div className="w-px h-4 bg-zinc-300 mx-1" />
                    <button className="p-1.5 text-zinc-500 hover:bg-zinc-100 rounded transition-colors text-xs font-semibold">H1</button>
                    <button className="p-1.5 text-zinc-500 hover:bg-zinc-100 rounded transition-colors text-xs font-semibold">H2</button>
                    <div className="w-px h-4 bg-zinc-300 mx-1" />
                    <button className="flex items-center gap-1.5 px-2 py-1 bg-zinc-900 border border-zinc-700 text-white rounded text-[10px] font-bold uppercase transition-all hover:bg-zinc-800 hover:shadow-lg">
                        <Sparkles className="w-2.5 h-2.5" />
                        Organize
                    </button>
                    <div className="w-px h-4 bg-zinc-300 mx-1" />
                    <button className="p-1.5 text-zinc-500 hover:bg-zinc-100 rounded transition-colors">
                        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 10h16M4 14h16M4 18h16" /></svg>
                    </button>
                    <button className="p-1.5 text-zinc-500 hover:bg-zinc-100 rounded transition-colors">
                        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 20l4-16m4 4l4 4-4 4M6 16l-4-4 4-4" /></svg>
                    </button>
                    <button className="p-1.5 text-zinc-500 hover:bg-zinc-100 rounded transition-colors">
                        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 10h.01M12 10h.01M16 10h.01M9 16H5a2 2 0 01-2-2V6a2 2 0 012-2h14a2 2 0 012 2v8a2 2 0 01-2 2h-5l-5 5v-5z" /></svg>
                    </button>
                </div>
            </div>
            {/* Editor Content */}
            <EditorContent editor={editor} />
            {charIndexRef.current < content.length && hasStarted && (
                <span className="inline-block w-2 h-5 bg-zinc-400 animate-pulse absolute" style={{ bottom: '1.5rem', left: 'auto' }} />
            )}
        </div>
    );
}

// Individual feature card component with scroll animation
function FeatureCard({ feature, index }: { feature: FeatureSection; index: number }) {
    const ref = useRef<HTMLDivElement>(null);
    const isInView = useInView(ref, { once: true, margin: "-50px" });
    const isEven = index % 2 === 0;

    return (
        <motion.div
            ref={ref}
            initial={{ opacity: 0, x: isEven ? -50 : 50 }}
            animate={isInView ? { opacity: 1, x: 0 } : { opacity: 0, x: isEven ? -50 : 50 }}
            transition={{ duration: 0.6, delay: 0.1 }}
            className={`flex flex-col ${isEven ? 'lg:flex-row' : 'lg:flex-row-reverse'} gap-8 items-center`}
        >
            {/* Info Side */}
            <div className="flex-1 max-w-md">
                <motion.div
                    initial={{ opacity: 0, y: 20 }}
                    animate={isInView ? { opacity: 1, y: 0 } : { opacity: 0, y: 20 }}
                    transition={{ duration: 0.5, delay: 0.2 }}
                    className="space-y-4"
                >
                    {/* Icon Badge */}
                    <div className={`inline-flex items-center gap-2 px-4 py-2 rounded-full ${feature.bgColor} border ${feature.borderColor}`}>
                        <feature.icon className={`w-5 h-5 ${feature.color}`} />
                        <span className={`text-sm font-semibold ${feature.color}`}>{feature.label}</span>
                    </div>

                    {/* Description */}
                    <p className="text-lg text-zinc-600 leading-relaxed">
                        {feature.description}
                    </p>

                    {/* Decorative gradient line */}
                    <div className={`h-1 w-24 rounded-full bg-gradient-to-r ${feature.gradient}`} />
                </motion.div>
            </div>

            {/* Editor Side - Streaming Content */}
            <motion.div
                initial={{ opacity: 0, scale: 0.95 }}
                animate={isInView ? { opacity: 1, scale: 1 } : { opacity: 0, scale: 0.95 }}
                transition={{ duration: 0.5, delay: 0.3 }}
                className="flex-1 w-full max-w-2xl"
            >
                <div className="relative">
                    {/* Glow effect */}
                    <div className={`absolute -inset-2 bg-gradient-to-r ${feature.gradient} rounded-2xl blur-xl opacity-20`} />

                    {/* Editor window */}
                    <div className="relative bg-white border border-zinc-200 rounded-2xl shadow-xl overflow-hidden">
                        {/* Editor content with streaming */}
                        <div className={`${feature.id === 'mermaid' ? 'min-h-[500px]' : 'min-h-[350px]'} overflow-hidden`}>
                            <StreamingEditor content={feature.content} isInView={isInView} />
                        </div>
                    </div>
                </div>
            </motion.div>
        </motion.div>
    );
}

export function LiveEditorPlayground() {
    return (
        <section className="py-24 bg-zinc-50 relative overflow-hidden">
            {/* Background pattern */}
            <div className="absolute inset-0 opacity-30">
                <div className="absolute inset-0" style={{
                    backgroundImage: 'radial-gradient(circle at 1px 1px, rgb(161 161 170 / 0.3) 1px, transparent 0)',
                    backgroundSize: '40px 40px'
                }} />
            </div>

            <div className="container mx-auto px-4 relative z-10 max-w-7xl">
                {/* Header */}
                <motion.div
                    initial={{ opacity: 0, y: 30 }}
                    whileInView={{ opacity: 1, y: 0 }}
                    viewport={{ once: true }}
                    transition={{ duration: 0.6 }}
                    className="text-center max-w-3xl mx-auto mb-20"
                >
                    <h2 className="text-4xl md:text-5xl font-bold text-zinc-900 mb-6 tracking-tight">
                        More Than Just Notes. <br />
                        <span className="text-transparent bg-clip-text bg-gradient-to-r from-zinc-600 to-zinc-900">
                            An Editor That Writes.
                        </span>
                    </h2>
                    <p className="text-xl text-zinc-600">
                        AI helps you draft notes from your books. Ask for summaries, comparisons, or diagrams—AI suggests the structure, you add your insights.
                    </p>
                </motion.div>

                {/* Feature Sections - Stacked Vertically */}
                <div className="space-y-24">
                    {FEATURES.map((feature, index) => (
                        <FeatureCard key={feature.id} feature={feature} index={index} />
                    ))}
                </div>
            </div>
        </section>
    );
}
