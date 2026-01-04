import { useState, useEffect, Suspense } from 'react';
import { Canvas } from '@react-three/fiber';
import { OrbitControls, Html, Line, ContactShadows } from '@react-three/drei';
import { forceSimulation, forceLink, forceManyBody, forceCenter } from 'd3-force-3d';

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

        // Very tight initial spread - nodes very close together
        nodes.forEach((node) => {
            node.x = (Math.random() - 0.5) * 2;
            node.y = (Math.random() - 0.5) * 2;
            node.z = (Math.random() - 0.5) * 2;
            node.vx = 0;
            node.vy = 0;
            node.vz = 0;
        });

        const simulation = forceSimulation(nodes as any)
            .force('link', forceLink(links).id((d: any) => d.id).distance(0.8).strength(0.6))
            .force('charge', forceManyBody().strength(-25))
            .force('center', forceCenter(0, 0, 0).strength(0.2))
            .numDimensions(3)
            .alphaDecay(0.02)
            .stop();

        // Run a shorter simulation to avoid thread blocking
        for (let i = 0; i < 80; ++i) {
            simulation.tick();

            const hasNaN = nodes.some(n =>
                n.x === undefined || n.y === undefined || n.z === undefined ||
                isNaN(n.x) || isNaN(n.y) || isNaN(n.z)
            );

            if (hasNaN) {
                // Fallback layout if simulation fails
                nodes.forEach((node, idx) => {
                    const angle = (idx / nodes.length) * Math.PI * 2;
                    const tier = Math.floor(idx / 5);
                    const radius = 2 + tier * 0.5;
                    node.x = Math.cos(angle) * radius;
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

                const opacity = hoveredNode ? (isRelated ? 0.6 : 0.05) : 0.2;
                const width = hoveredNode ? (isRelated ? 1.5 : 0.5) : 0.8;
                const color = hoveredNode && isRelated ? "#3b82f6" : "#94a3b8";

                return (
                    <Line
                        key={i}
                        points={[[source.x, source.y, source.z || 0], [target.x, target.y, target.z || 0]]}
                        color={color}
                        lineWidth={width}
                        transparent
                        opacity={opacity}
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

                // Bigger nodes!
                const baseSize = 0.35 + (node.degree * 0.08);
                const size = isHovered ? baseSize * 1.5 : baseSize;
                const color = isHovered ? "#2563eb" : (isNeighbor ? "#60a5fa" : (node.degree > 3 ? "#1e293b" : "#64748b"));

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
                                emissive={isHovered ? "#2563eb" : "#000000"}
                                emissiveIntensity={isHovered ? 0.5 : 0}
                                roughness={0.1}
                                metalness={0.1}
                                clearcoat={1}
                                clearcoatRoughness={0.1}
                                reflectivity={1}
                                transmission={0}
                            />
                        </mesh>

                        {!isDimmed && (
                            <Html
                                position={[0, size + 0.15, 0]}
                                center
                                className="pointer-events-none select-none"
                                style={{ opacity: isDimmed ? 0 : 1, transition: 'opacity 0.2s' }}
                            >
                                <div
                                    style={{
                                        color: '#0f172a',
                                        fontSize: isHovered ? '12px' : '9px',
                                        fontWeight: isHovered ? '700' : '600',
                                        fontFamily: 'Inter, sans-serif',
                                        background: 'rgba(255,255,255,0.85)',
                                        backdropFilter: 'blur(4px)',
                                        padding: '3px 8px',
                                        borderRadius: '12px',
                                        whiteSpace: 'nowrap',
                                        boxShadow: '0 2px 8px rgba(0,0,0,0.1)',
                                        border: '1px solid rgba(255,255,255,0.5)'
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
        <div className="absolute inset-0 z-0 h-full w-full bg-zinc-50">
            <Canvas
                shadows
                camera={{ position: [0, 0, 10], fov: 50 }}
                style={{ background: 'transparent' }}
            >
                <Suspense fallback={null}>
                    {/* Environment removed to prevent fetch errors. Using lights for illumination. */}
                    <ambientLight intensity={0.8} />
                    <hemisphereLight intensity={0.5} groundColor="#f0f0f0" />
                    <pointLight position={[20, 20, 20]} intensity={1.5} castShadow shadow-mapSize={[1024, 1024]} />
                    <pointLight position={[-10, 10, -10]} intensity={0.8} color="#60a5fa" />
                    <spotLight position={[0, 15, 0]} angle={0.3} penumbra={1} intensity={1} castShadow />

                    <OrbitControls enableZoom={true} enablePan={true} autoRotate={true} autoRotateSpeed={0.2} maxDistance={30} minDistance={3} />

                    <NetworkGraph />

                    <ContactShadows position={[0, -6, 0]} opacity={0.4} scale={30} blur={2} far={8} color="#000000" />
                </Suspense>
            </Canvas>
        </div>
    );
}
