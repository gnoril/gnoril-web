import { useState } from 'react';
import { motion } from 'framer-motion';
import { TiptapEditor } from './demo/chat/TiptapEditor';
import type { TOCItem, Annotation, Note } from '@/types';
import { Sparkles, AtSign, Hash, Percent, Link2 } from 'lucide-react';

// Sample data for the playground
const SAMPLE_TOC: TOCItem[] = [
    { id: 'ch1', label: 'Chapter 1: The Beginning', href: 'ch1' },
    { id: 'ch2', label: 'Chapter 2: Deep Work', href: 'ch2' },
    { id: 'ch3', label: 'Chapter 3: Flow States', href: 'ch3' },
    { id: 'ch4', label: 'Chapter 4: The Compound Effect', href: 'ch4' },
    { id: 'conclusion', label: 'Conclusion: Building Your System', href: 'conclusion' },
];

const SAMPLE_ANNOTATIONS: Annotation[] = [
    { cfiRange: 'cfi1', text: 'The quality of your attention determines the quality of your life', color: 'yellow', type: 'highlight' },
    { cfiRange: 'cfi2', text: 'Deep work is the ability to focus without distraction', color: 'blue', type: 'highlight' },
    { cfiRange: 'cfi3', text: 'Clarity about what matters provides clarity about what does not', color: 'green', type: 'highlight' },
];

const SAMPLE_NOTES: Note[] = [
    { id: 'n1', title: 'My Reading Goals', content: '', createdAt: Date.now(), updatedAt: Date.now() },
    { id: 'n2', title: 'Key Takeaways', content: '', createdAt: Date.now(), updatedAt: Date.now() },
    { id: 'n3', title: 'Action Items', content: '', createdAt: Date.now(), updatedAt: Date.now() },
];

const SAMPLE_BOOKS = [
    { id: 'book1', title: 'Deep Work', author: 'Cal Newport' },
    { id: 'book2', title: 'Atomic Habits', author: 'James Clear' },
    { id: 'book3', title: 'The Compound Effect', author: 'Darren Hardy' },
];

const TAG_HINTS = [
    { key: '@', label: 'Highlights', desc: 'Reference your highlights', icon: AtSign, color: 'text-amber-400' },
    { key: '#', label: 'Chapters', desc: 'Link to chapters', icon: Hash, color: 'text-blue-400' },
    { key: '%', label: 'Notes', desc: 'Connect your notes', icon: Percent, color: 'text-emerald-400' },
    { key: '&', label: 'Books', desc: 'Cross-book references', icon: Link2, color: 'text-purple-400' },
];

export function SemanticPlayground() {
    const [content, setContent] = useState('');

    return (
        <div className="mt-16 max-w-4xl mx-auto">
            {/* Header */}
            <motion.div
                initial={{ opacity: 0, y: 20 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                transition={{ duration: 0.5 }}
                className="text-center mb-8"
            >
                <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-zinc-800/50 border border-zinc-700/50 mb-4">
                    <Sparkles className="w-4 h-4 text-amber-400" />
                    <span className="text-sm text-zinc-300">Try it yourself</span>
                </div>
                <h3 className="text-2xl md:text-3xl font-bold text-white mb-2">
                    Interactive Playground
                </h3>
                <p className="text-zinc-400 text-sm max-w-lg mx-auto">
                    Start typing with <kbd className="px-1.5 py-0.5 rounded bg-zinc-800 text-amber-400 font-mono text-xs">@</kbd> <kbd className="px-1.5 py-0.5 rounded bg-zinc-800 text-blue-400 font-mono text-xs">#</kbd> <kbd className="px-1.5 py-0.5 rounded bg-zinc-800 text-emerald-400 font-mono text-xs">%</kbd> <kbd className="px-1.5 py-0.5 rounded bg-zinc-800 text-purple-400 font-mono text-xs">&</kbd> to reference your context
                </p>
            </motion.div>

            {/* Tag Hints Bar */}
            <motion.div
                initial={{ opacity: 0, y: 10 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                transition={{ duration: 0.4, delay: 0.1 }}
                className="flex flex-wrap justify-center gap-3 mb-6"
            >
                {TAG_HINTS.map((hint) => (
                    <div
                        key={hint.key}
                        className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-zinc-800/30 border border-zinc-700/30 hover:border-zinc-600/50 transition-colors cursor-default"
                    >
                        <kbd className={`font-mono text-lg font-bold ${hint.color}`}>{hint.key}</kbd>
                        <div className="text-left">
                            <div className="text-xs font-medium text-zinc-300">{hint.label}</div>
                            <div className="text-[10px] text-zinc-500">{hint.desc}</div>
                        </div>
                    </div>
                ))}
            </motion.div>

            {/* Editor Container */}
            <motion.div
                initial={{ opacity: 0, scale: 0.98 }}
                whileInView={{ opacity: 1, scale: 1 }}
                viewport={{ once: true }}
                transition={{ duration: 0.5, delay: 0.2 }}
                className="relative"
            >
                {/* Glow effect */}
                <div className="absolute -inset-1 bg-gradient-to-r from-amber-500/20 via-purple-500/20 to-blue-500/20 rounded-2xl blur-xl opacity-50"></div>

                {/* Editor window */}
                <div className="relative bg-zinc-900 border border-zinc-700/50 rounded-2xl overflow-hidden shadow-2xl">
                    {/* Window chrome */}
                    <div className="flex items-center gap-2 px-4 py-3 bg-zinc-800/50 border-b border-zinc-700/50">
                        <div className="flex gap-1.5">
                            <div className="w-3 h-3 rounded-full bg-red-500/80"></div>
                            <div className="w-3 h-3 rounded-full bg-yellow-500/80"></div>
                            <div className="w-3 h-3 rounded-full bg-green-500/80"></div>
                        </div>
                        <span className="text-xs text-zinc-500 ml-2 font-mono">semantic-note.md</span>
                    </div>

                    {/* Editor content area */}
                    <div className="p-4 min-h-[200px] max-h-[300px] overflow-y-auto">
                        <TiptapEditor
                            content={content}
                            onUpdate={setContent}
                            toc={SAMPLE_TOC}
                            annotations={SAMPLE_ANNOTATIONS}
                            notes={SAMPLE_NOTES}
                            availableBooks={SAMPLE_BOOKS}
                            bookKey="playground"
                            minimal
                            onNavigate={(ref) => {
                                console.log('Navigate to:', ref);
                            }}
                            onOpenNote={(id) => {
                                console.log('Open note:', id);
                            }}
                            onSwitchBook={(id) => {
                                console.log('Switch to book:', id);
                            }}
                        />
                    </div>

                    {/* Placeholder hint */}
                    {!content && (
                        <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                            <p className="text-zinc-600 text-sm">
                                Start typing... try <span className="text-amber-400">@quality</span> or <span className="text-blue-400">#Chapter</span>
                            </p>
                        </div>
                    )}
                </div>
            </motion.div>

            {/* Helper text */}
            <motion.p
                initial={{ opacity: 0 }}
                whileInView={{ opacity: 1 }}
                viewport={{ once: true }}
                transition={{ duration: 0.5, delay: 0.4 }}
                className="text-center text-zinc-500 text-xs mt-4"
            >
                💡 Pro tip: Type a trigger key, then start typing to search. Press Enter or click to select.
            </motion.p>
        </div>
    );
}
