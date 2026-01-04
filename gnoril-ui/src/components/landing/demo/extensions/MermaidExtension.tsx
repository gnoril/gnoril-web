
import { Node, mergeAttributes } from '@tiptap/core';
import { ReactNodeViewRenderer, NodeViewWrapper } from '@tiptap/react';
import React, { useState, useEffect, useRef } from 'react';
import mermaid from 'mermaid';

mermaid.initialize({
    startOnLoad: false,
    theme: 'default',
});

const MermaidComponent = (props: any) => {
    const [code, setCode] = useState(props.node.attrs.code || 'graph TD\nA[Start] --> B[End]');
    const [svg, setSvg] = useState('');
    const [error, setError] = useState('');
    const [isEditing, setIsEditing] = useState(false);
    const containerRef = useRef<HTMLDivElement>(null);

    const renderDiagram = async (currentCode: string) => {
        try {
            const id = `mermaid-${Math.random().toString(36).substr(2, 9)}`;
            const { svg } = await mermaid.render(id, currentCode);
            setSvg(svg);
            setError('');
        } catch (e) {
            console.error('Mermaid error:', e);
            setError('Syntax error in Mermaid diagram');
        }
    };

    useEffect(() => {
        renderDiagram(code);
    }, [code]);

    const handleCodeChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
        const newCode = e.target.value;
        setCode(newCode);
        props.updateAttributes({ code: newCode });
    };

    return (
        <NodeViewWrapper className="mermaid-component my-4 relative group">
            <button
                className="absolute top-2 right-2 z-10 text-xs bg-zinc-100 hover:bg-zinc-200 px-2 py-1 rounded text-zinc-600 transition-all opacity-0 group-hover:opacity-100"
                onClick={() => setIsEditing(!isEditing)}
            >
                {isEditing ? 'Hide Source' : 'Edit Source'}
            </button>

            {isEditing && (
                <textarea
                    className="w-full h-32 bg-zinc-50 text-zinc-900 font-mono text-sm p-2 rounded border border-zinc-200 mb-2 focus:outline-none focus:border-zinc-400 focus:ring-1 focus:ring-zinc-400"
                    value={code}
                    onChange={handleCodeChange}
                />
            )}

            {error && <div className="text-red-500 text-xs mb-2">{error}</div>}

            <div
                ref={containerRef}
                className="mermaid-preview overflow-x-auto min-h-[50px] flex items-center justify-center"
                dangerouslySetInnerHTML={{ __html: svg }}
            />
        </NodeViewWrapper>
    );
};

export const MermaidExtension = Node.create({
    name: 'mermaid',
    group: 'block',
    atom: true,

    addAttributes() {
        return {
            code: {
                default: 'graph TD\nA[Client] --> B[Load Balancer]\nB --> C[Server01]\nB --> D[Server02]',
            },
        };
    },

    parseHTML() {
        return [{ tag: 'mermaid-diagram' }];
    },

    renderHTML({ HTMLAttributes }) {
        return ['mermaid-diagram', mergeAttributes(HTMLAttributes)];
    },

    addNodeView() {
        return ReactNodeViewRenderer(MermaidComponent);
    },
});
