import { useState, useEffect, Suspense, useRef } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { OrbitControls, Html, Line, ContactShadows, Environment, Float } from '@react-three/drei';
import { forceSimulation, forceLink, forceManyBody, forceCenter } from 'd3-force-3d';
import * as THREE from 'three';

// --- Data Input in Triple Format ---
const TRIPLES = [
    { head: "Philosophy", relation: "has_topic", tail: "Existentialism", weight: 1.0 },
    { head: "Philosophy", relation: "has_topic", tail: "Stoicism", weight: 1.0 },
    { head: "Literature", relation: "has_topic", tail: "Modernism", weight: 1.0 },

    { head: "Existentialism", relation: "authored_by", tail: "Albert Camus", weight: 0.8 },
    { head: "Existentialism", relation: "authored_by", tail: "Jean-Paul Sartre", weight: 0.8 },
    { head: "Existentialism", relation: "authored_by", tail: "Franz Kafka", weight: 0.8 },

    { head: "Stoicism", relation: "authored_by", tail: "Marcus Aurelius", weight: 0.8 },

    { head: "Modernism", relation: "authored_by", tail: "Franz Kafka", weight: 0.8 },
    { head: "Modernism", relation: "authored_by", tail: "Virginia Woolf", weight: 0.8 },

    { head: "Albert Camus", relation: "wrote", tail: "The Stranger", weight: 0.9 },
    { head: "Jean-Paul Sartre", relation: "wrote", tail: "Nausea", weight: 0.9 },
    { head: "Marcus Aurelius", relation: "wrote", tail: "Meditations", weight: 0.9 },
    { head: "Franz Kafka", relation: "wrote", tail: "The Metamorphosis", weight: 0.9 },
    { head: "Virginia Woolf", relation: "wrote", tail: "Mrs. Dalloway", weight: 0.9 },

    { head: "Albert Camus", relation: "influenced", tail: "Jean-Paul Sartre", weight: 0.5 },
    { head: "Franz Kafka", relation: "influenced", tail: "Albert Camus", weight: 0.6 },
];

// --- Types ---
type NodeData = {
    id: string;
    x?: number;
    y?: number;
    z?: number;
    degree: number;
    neighbors: Set<string>;
    vx?: number;
    vy?: number;
    vz?: number;
};

type LinkData = {
    source: string | NodeData;
    target: string | NodeData;
    weight: number;
};

// --- Utilities to Process Data ---
const processTriples = (triples: typeof TRIPLES) => {
    const nodesMap = new Map<string, NodeData>();
    const links: LinkData[] = [];

    triples.forEach(t => {
        if (!nodesMap.has(t.head)) nodesMap.set(t.head, { id: t.head, degree: 0, neighbors: new Set() });
        if (!nodesMap.has(t.tail)) nodesMap.set(t.tail, { id: t.tail, degree: 0, neighbors: new Set() });

        const source = nodesMap.get(t.head)!;
        const target = nodesMap.get(t.tail)!;

        source.degree += 1;
        target.degree += 1;
        source.neighbors.add(target.id);
        target.neighbors.add(source.id);

        links.push({ source: t.head, target: t.tail, weight: t.weight });
    });

    return { nodes: Array.from(nodesMap.values()), links };
};

function NetworkGraph() {
    const [data, setData] = useState<{ nodes: NodeData[], links: LinkData[] } | null>(null);
    const [hoveredNode, setHoveredNode] = useState<string | null>(null);

    useEffect(() => {
        const { nodes, links } = processTriples(TRIPLES);

        // Very tight initial spread
        nodes.forEach((node) => {
            node.x = (Math.random() - 0.5) * 2;
            node.y = (Math.random() - 0.5) * 2;
            node.z = (Math.random() - 0.5) * 2;
            node.vx = 0;
            node.vy = 0;
            node.vz = 0;
        });

        const simulation = forceSimulation(nodes as any)
            .force('link', forceLink(links).id((d: any) => d.id).distance(0.8).strength(0.5)) // Slightly relaxed for cleaner spread
            .force('charge', forceManyBody().strength(-30)) // Increased repulsion to prevent overlap
            .force('center', forceCenter(5, 0, 0).strength(0.2)) // COMPOSITION: Shifted RIGHT (x=5)
            .numDimensions(3)
            .alphaDecay(0.01)
            .stop();

        // Run simulation
        for (let i = 0; i < 150; ++i) { // More iterations for stability
            simulation.tick();

            const hasNaN = nodes.some(n =>
                n.x === undefined || n.y === undefined || n.z === undefined ||
                isNaN(n.x) || isNaN(n.y) || isNaN(n.z)
            );

            if (hasNaN) {
                // Fallback
                nodes.forEach((node, idx) => {
                    const angle = (idx / nodes.length) * Math.PI * 2;
                    const tier = Math.floor(idx / 5);
                    const radius = 2 + tier * 0.5;
                    node.x = Math.cos(angle) * radius + 5; // Fallback offset
                    node.y = Math.sin(angle) * radius;
                    node.z = (tier - 1) * 1.5;
                });
                break;
            }
        }

        setData({ nodes, links });
        return () => { simulation.stop(); };
    }, []);

    if (!data) return null;

    const { nodes, links } = data;

    return (
        <group>
            {links.map((link, i) => {
                const source = link.source as NodeData;
                const target = link.target as NodeData;

                if (!source || !target ||
                    source.x === undefined || target.x === undefined ||
                    source.y === undefined || target.y === undefined ||
                    isNaN(source.x) || isNaN(target.x) ||
                    isNaN(source.y) || isNaN(target.y)) {
                    return null;
                }

                const isConnected = hoveredNode && (
                    (source.id === hoveredNode && target.id === hoveredNode) ||
                    (source.id === hoveredNode && target.neighbors.has(hoveredNode)) ||
                    (target.id === hoveredNode && source.neighbors.has(hoveredNode))
                );
                const isRelated = hoveredNode ? (source.id === hoveredNode || target.id === hoveredNode || isConnected) : true;

                const opacity = hoveredNode ? (isRelated ? 0.8 : 0.05) : 0.3;
                const width = hoveredNode ? (isRelated ? 2 : 0.5) : 1;
                const color = hoveredNode && isRelated ? "#60a5fa" : "#475569"; // Slate-600 default

                return (
                    <Line
                        key={i}
                        points={[[source.x, source.y, source.z || 0], [target.x, target.y, target.z || 0]]}
                        color={color}
                        lineWidth={width}
                        transparent
                        opacity={opacity}
                        depthWrite={false} // Better for transparency
                    />
                );
            })}

            {nodes.map((node) => {
                if (node.x === undefined || node.y === undefined ||
                    isNaN(node.x) || isNaN(node.y)) {
                    return null;
                }

                const isHovered = hoveredNode === node.id;
                const isNeighbor = hoveredNode && node.neighbors.has(hoveredNode);
                const isDimmed = hoveredNode && !isHovered && !isNeighbor;

                // Dynamic size based on importance (degree)
                const baseSize = 0.4 + (node.degree * 0.1);
                const size = isHovered ? baseSize * 1.2 : baseSize;

                // Color Palette: Primary nodes darker blue, leaf nodes lighter
                const baseColor = node.degree > 3 ? "#1e3a8a" : "#3b82f6"; // Blue-900 vs Blue-500
                const color = isHovered ? "#60a5fa" : (isNeighbor ? "#93c5fd" : baseColor);

                return (
                    <group
                        key={node.id}
                        position={[node.x, node.y, node.z || 0]}
                        onPointerOver={(e) => { e.stopPropagation(); document.body.style.cursor = 'pointer'; setHoveredNode(node.id); }}
                        onPointerOut={() => { document.body.style.cursor = 'auto'; setHoveredNode(null); }}
                    >
                        <mesh castShadow receiveShadow>
                            <sphereGeometry args={[size, 64, 64]} />
                            <meshPhysicalMaterial
                                color={color}
                                emissive={isHovered ? "#60a5fa" : color}
                                emissiveIntensity={isHovered ? 0.8 : 0.2}
                                roughness={0.1}
                                metalness={0.8} // High reflectivity
                                clearcoat={1}
                                clearcoatRoughness={0.1}
                                reflectivity={1}
                                envMapIntensity={2}
                                transmission={0}
                            />
                        </mesh>

                        {!isDimmed && (
                            <Html
                                position={[0, size + 0.2, 0]}
                                center
                                className="pointer-events-none select-none"
                                style={{ opacity: isDimmed ? 0 : 1, transition: 'opacity 0.2s' }}
                            >
                                <div
                                    style={{
                                        color: '#f8fafc',
                                        fontSize: isHovered ? '12px' : '10px',
                                        fontWeight: isHovered ? '700' : '600',
                                        fontFamily: 'Inter, sans-serif',
                                        background: 'rgba(15, 23, 42, 0.8)', // Slate-900 transparent
                                        backdropFilter: 'blur(8px)',
                                        padding: '4px 10px',
                                        borderRadius: '6px',
                                        whiteSpace: 'nowrap',
                                        boxShadow: '0 4px 6px -1px rgba(0, 0, 0, 0.5)',
                                        border: '1px solid rgba(148, 163, 184, 0.2)', // Slate-400 border
                                    }}
                                >
                                    {node.id}
                                </div>
                            </Html>
                        )}
                    </group>
                );
            })}
        </group>
    );
}

export default function KnowledgeGraphScene() {
    return (
        <div className="absolute inset-0 z-0 h-full w-full bg-transparent">
            <Canvas
                shadows
                camera={{ position: [0, 0, 15], fov: 45 }} // Moved camera back slightly
                style={{ background: 'transparent' }}
                dpr={[1, 2]} // High DPI
            >
                <Suspense fallback={null}>
                    {/* Realistic Lighting Environment */}
                    <Environment preset="city" />

                    {/* Additional Accent Lights */}
                    <ambientLight intensity={0.2} />
                    <pointLight position={[10, 10, 10]} intensity={1} color="#3b82f6" />
                    <pointLight position={[-10, -10, -10]} intensity={0.5} color="#ec4899" /> {/* Subtle pink rim light */}

                    <Float speed={2} rotationIntensity={0.5} floatIntensity={0.5}>
                        <NetworkGraph />
                    </Float>

                    <OrbitControls
                        enableZoom={false}
                        enablePan={false}
                        autoRotate={true}
                        autoRotateSpeed={0.5}
                        maxPolarAngle={Math.PI / 1.5}
                        minPolarAngle={Math.PI / 3}
                    />

                    <ContactShadows position={[0, -6, 0]} opacity={0.4} scale={40} blur={2.5} far={4.5} color="#000000" />
                </Suspense>
            </Canvas>
        </div>
    );
}
