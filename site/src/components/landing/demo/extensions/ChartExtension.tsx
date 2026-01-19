import { Node, mergeAttributes } from '@tiptap/core';
import { ReactNodeViewRenderer, NodeViewWrapper } from '@tiptap/react';
import React, { useState, useEffect, useRef } from 'react';
import { Chart, registerables } from 'chart.js';

// Register all Chart.js components
Chart.register(...registerables);

interface ChartConfig {
    type: 'bar' | 'line' | 'pie' | 'doughnut' | 'radar' | 'polarArea' | 'bubble' | 'scatter';
    data: {
        labels?: string[];
        datasets: Array<{
            label?: string;
            data: number[] | Array<{ x: number; y: number; r?: number }>;
            backgroundColor?: string | string[];
            borderColor?: string | string[];
            borderWidth?: number;
            fill?: boolean;
        }>;
    };
    options?: Record<string, any>;
}

const ChartComponent = (props: any) => {
    const [config, setConfig] = useState<ChartConfig>(() => {
        try {
            return JSON.parse(props.node.attrs.config || '{}');
        } catch {
            return {
                type: 'bar',
                data: {
                    labels: ['Red', 'Blue', 'Yellow'],
                    datasets: [{ label: 'Sample', data: [12, 19, 3], backgroundColor: ['#ef4444', '#3b82f6', '#eab308'] }]
                }
            };
        }
    });
    const [error, setError] = useState('');
    const [isEditing, setIsEditing] = useState(false);
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const chartRef = useRef<Chart | null>(null);

    useEffect(() => {
        if (!canvasRef.current) return;

        // Destroy existing chart
        if (chartRef.current) {
            chartRef.current.destroy();
        }

        try {
            chartRef.current = new Chart(canvasRef.current, {
                type: config.type || 'bar',
                data: config.data || { labels: [], datasets: [] },
                options: {
                    responsive: true,
                    maintainAspectRatio: true,
                    plugins: {
                        legend: {
                            position: 'top',
                        },
                    },
                    ...config.options,
                },
            });
            setError('');
        } catch (e: any) {
            console.error('Chart.js error:', e);
            setError(`Chart error: ${e.message}`);
        }

        return () => {
            if (chartRef.current) {
                chartRef.current.destroy();
            }
        };
    }, [config]);

    const handleConfigChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
        try {
            const newConfig = JSON.parse(e.target.value);
            setConfig(newConfig);
            props.updateAttributes({ config: e.target.value });
            setError('');
        } catch (err) {
            setError('Invalid JSON');
        }
    };

    return (
        <NodeViewWrapper className="chart-component my-4 relative group">
            <button
                className="absolute top-2 right-2 z-10 text-xs bg-zinc-100 hover:bg-zinc-200 px-2 py-1 rounded text-zinc-600 transition-all opacity-0 group-hover:opacity-100"
                onClick={() => setIsEditing(!isEditing)}
            >
                {isEditing ? 'Hide Config' : 'Edit Config'}
            </button>

            {isEditing && (
                <textarea
                    className="w-full h-40 bg-zinc-50 text-zinc-900 font-mono text-xs p-2 rounded border border-zinc-200 mb-2 focus:outline-none focus:border-zinc-400 focus:ring-1 focus:ring-zinc-400"
                    value={JSON.stringify(config, null, 2)}
                    onChange={handleConfigChange}
                />
            )}

            {error && <div className="text-red-500 text-xs mb-2">{error}</div>}

            <div className="chart-preview bg-white rounded-lg p-4 min-h-[200px] max-h-[400px] flex items-center justify-center">
                <canvas ref={canvasRef} />
            </div>
        </NodeViewWrapper>
    );
};

export const ChartExtension = Node.create({
    name: 'chart',
    group: 'block',
    atom: true,

    addAttributes() {
        return {
            config: {
                default: JSON.stringify({
                    type: 'bar',
                    data: {
                        labels: ['January', 'February', 'March', 'April', 'May'],
                        datasets: [{
                            label: 'Monthly Data',
                            data: [65, 59, 80, 81, 56],
                            backgroundColor: [
                                'rgba(99, 102, 241, 0.5)',
                                'rgba(168, 85, 247, 0.5)',
                                'rgba(236, 72, 153, 0.5)',
                                'rgba(59, 130, 246, 0.5)',
                                'rgba(16, 185, 129, 0.5)',
                            ],
                            borderColor: [
                                'rgb(99, 102, 241)',
                                'rgb(168, 85, 247)',
                                'rgb(236, 72, 153)',
                                'rgb(59, 130, 246)',
                                'rgb(16, 185, 129)',
                            ],
                            borderWidth: 1,
                        }],
                    },
                }),
            },
        };
    },

    parseHTML() {
        return [{ tag: 'chart-diagram' }];
    },

    renderHTML({ HTMLAttributes }) {
        return ['chart-diagram', mergeAttributes(HTMLAttributes)];
    },

    addNodeView() {
        return ReactNodeViewRenderer(ChartComponent);
    },
});
