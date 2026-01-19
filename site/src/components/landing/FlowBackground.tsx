import { useEffect, useRef } from 'react';

export function FlowBackground() {
    const canvasRef = useRef<HTMLCanvasElement>(null);

    useEffect(() => {
        const canvas = canvasRef.current;
        if (!canvas) return;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        let animationFrameId: number;
        let particles: Particle[] = [];
        let width = window.innerWidth;
        let height = window.innerHeight;

        // Configuration
        const PARTICLE_COUNT = 80;
        const CONNECTION_DISTANCE = 140;
        const MOUSE_DISTANCE = 250;

        // Group Definitions
        // 0: Characters (Top-Left)
        // 1: Locations (Top-Right)
        // 2: Items (Bottom-Left)
        // 3: Concepts (Bottom-Right)
        type GroupType = 0 | 1 | 2 | 3;

        const WORD_DATA: { text: string; group: GroupType }[] = [
            // Characters (Group 0)
            { text: "Dorothy", group: 0 }, { text: "Toto", group: 0 }, { text: "Scarecrow", group: 0 },
            { text: "TinMan", group: 0 }, { text: "Lion", group: 0 }, { text: "Glinda", group: 0 },
            { text: "Witch", group: 0 }, { text: "Wizard", group: 0 }, { text: "Oz", group: 0 },
            { text: "Em", group: 0 }, { text: "Henry", group: 0 }, { text: "Boq", group: 0 },
            { text: "Munchkins", group: 0 }, { text: "Kalidahs", group: 0 }, { text: "Stork", group: 0 },
            { text: "Mice", group: 0 }, { text: "Gatekeeper", group: 0 }, { text: "Guardian", group: 0 },
            { text: "Jellia", group: 0 }, { text: "Princess", group: 0 }, { text: "Gayelette", group: 0 },
            { text: "Quelala", group: 0 }, { text: "Monkeys", group: 0 }, { text: "Trees", group: 0 },

            // Locations (Group 1)
            { text: "Emerald", group: 1 }, { text: "BrickRoad", group: 1 }, { text: "Kansas", group: 1 },
            { text: "Munchkin", group: 1 }, { text: "Quadling", group: 1 }, { text: "Winkie", group: 1 },
            { text: "Gillikin", group: 1 }, { text: "Poppies", group: 1 }, { text: "Castle", group: 1 },
            { text: "Forest", group: 1 }, { text: "Cornfield", group: 1 }, { text: "River", group: 1 },
            { text: "Desert", group: 1 }, { text: "Valley", group: 1 }, { text: "Cyclops", group: 1 },

            // Items (Group 2)
            { text: "Shoes", group: 2 }, { text: "Cap", group: 2 }, { text: "Oil", group: 2 },
            { text: "Basket", group: 2 }, { text: "Spectacles", group: 2 }, { text: "Balloon", group: 2 },
            { text: "Cyclone", group: 2 }, { text: "Bucket", group: 2 }, { text: "Kiss", group: 2 },
            { text: "Broom", group: 2 }, { text: "Axe", group: 2 }, { text: "Silk", group: 2 },
            { text: "Pins", group: 2 }, { text: "Courage", group: 2 }, { text: "Belt", group: 2 },

            // Concepts (Group 3)
            { text: "Brains", group: 3 }, { text: "Heart", group: 3 }, { text: "Home", group: 3 },
            { text: "Friendship", group: 3 }, { text: "Magic", group: 3 }, { text: "Humbug", group: 3 },
            { text: "Dreams", group: 3 }, { text: "Journey", group: 3 }, { text: "Belief", group: 3 },
            { text: "Power", group: 3 }, { text: "Illusion", group: 3 }, { text: "Wisdom", group: 3 },
            { text: "Love", group: 3 }, { text: "Bravery", group: 3 }, { text: "Loyalty", group: 3 },
            { text: "Kindness", group: 3 }, { text: "Fear", group: 3 }, { text: "Hope", group: 3 },
            { text: "Adventure", group: 3 }, { text: "Quest", group: 3 }, { text: "Family", group: 3 },
            { text: "Destiny", group: 3 }, { text: "Innocence", group: 3 }, { text: "Evil", group: 3 }
        ];

        // Shuffle helper
        const shuffleArray = (array: typeof WORD_DATA) => {
            const arr = [...array];
            for (let i = arr.length - 1; i > 0; i--) {
                const j = Math.floor(Math.random() * (i + 1));
                [arr[i], arr[j]] = [arr[j], arr[i]];
            }
            return arr;
        };

        // State
        const mouse = { x: 0, y: 0 };
        let availableData: typeof WORD_DATA = [];

        const resize = () => {
            width = window.innerWidth;
            height = window.innerHeight;
            canvas.width = width;
            canvas.height = height;
            initParticles();
        };

        class Particle {
            x: number;
            y: number;
            vx: number;
            vy: number;
            size: number;
            color: string;
            text: string;
            group: GroupType;
            targetX: number;
            targetY: number;

            constructor(data: { text: string; group: GroupType }) {
                this.x = Math.random() * width;
                this.y = Math.random() * height;
                this.vx = (Math.random() - 0.5) * 0.3;
                this.vy = (Math.random() - 0.5) * 0.3;
                this.size = Math.random() * 2 + 1;

                // Monochrome Theme: Black/Grey dots
                const shades = ["rgba(0, 0, 0, ", "rgba(80, 80, 80, ", "rgba(40, 40, 40, "];
                this.color = shades[Math.floor(Math.random() * shades.length)];

                this.text = data.text;
                this.group = data.group;

                // Determine attraction center based on group (Quadrants)
                // 0: Top-Left, 1: Top-Right, 2: Bottom-Left, 3: Bottom-Right
                if (this.group === 0) {
                    this.targetX = width * 0.25;
                    this.targetY = height * 0.25;
                } else if (this.group === 1) {
                    this.targetX = width * 0.75;
                    this.targetY = height * 0.25;
                } else if (this.group === 2) {
                    this.targetX = width * 0.25;
                    this.targetY = height * 0.75;
                } else {
                    this.targetX = width * 0.75;
                    this.targetY = height * 0.75;
                }

                // Spawn closer to target (Spread around the target center)
                // instead of full random screen. Covers roughly 30% of screen.
                const spreadX = width * 0.3;
                const spreadY = height * 0.3;

                this.x = this.targetX + (Math.random() - 0.5) * spreadX;
                this.y = this.targetY + (Math.random() - 0.5) * spreadY;

                // Very slow initial velocity
                this.vx = (Math.random() - 0.5) * 0.1;
                this.vy = (Math.random() - 0.5) * 0.1;
            }

            update() {
                // Group Attraction Force (Gentle pull to quadrant center)
                const dxGroup = this.targetX - this.x;
                const dyGroup = this.targetY - this.y;

                // Ultra weak force to just barely keep them in sector
                this.vx += dxGroup * 0.00001;
                this.vy += dyGroup * 0.00001;

                this.x += this.vx;
                this.y += this.vy;

                // Mouse repulsion
                const dx = mouse.x - this.x;
                const dy = mouse.y - this.y;
                const distance = Math.sqrt(dx * dx + dy * dy);

                if (distance < MOUSE_DISTANCE) {
                    const forceDirectionX = dx / distance;
                    const forceDirectionY = dy / distance;
                    const force = (MOUSE_DISTANCE - distance) / MOUSE_DISTANCE;
                    // Reduced repulsion force for slower feel
                    this.vx -= forceDirectionX * force * 0.02;
                    this.vy -= forceDirectionY * force * 0.02;
                }

                // Higher Damping for slower movement (was 0.995)
                this.vx *= 0.99;
                this.vy *= 0.99;

                // Bounce off edges
                if (this.x < 0 || this.x > width) this.vx *= -1;
                if (this.y < 0 || this.y > height) this.vy *= -1;
            }

            draw() {
                if (!ctx) return;
                // Draw Dot (Black/Grey)
                ctx.fillStyle = this.color + "0.6)";
                ctx.beginPath();
                ctx.arc(this.x, this.y, this.size, 0, Math.PI * 2);
                ctx.fill();

                // Draw Text - PURE BLACK
                ctx.font = "bold 11px 'Fira Code', monospace";
                ctx.fillStyle = "rgba(0, 0, 0, 0.85)";
                ctx.fillText(this.text, this.x + 8, this.y + 3);
            }
        }

        const initParticles = () => {
            particles = [];
            availableData = shuffleArray(WORD_DATA);
            const count = Math.min(PARTICLE_COUNT, availableData.length);

            for (let i = 0; i < count; i++) {
                particles.push(new Particle(availableData[i]));
            }
        };

        const animate = () => {
            if (!ctx) return;
            ctx.clearRect(0, 0, width, height);

            for (let i = 0; i < particles.length; i++) {
                particles[i].update();
                particles[i].draw();

                // Draw connections
                for (let j = i; j < particles.length; j++) {
                    const dx = particles[i].x - particles[j].x;
                    const dy = particles[i].y - particles[j].y;
                    const distance = Math.sqrt(dx * dx + dy * dy);

                    if (distance < CONNECTION_DISTANCE) {
                        ctx.beginPath();
                        let opacity = 1 - (distance / CONNECTION_DISTANCE);

                        // Stronger/Darker connections for same group
                        if (particles[i].group === particles[j].group) {
                            ctx.strokeStyle = `rgba(0, 0, 0, ${opacity * 0.25})`; // Black lines
                            ctx.lineWidth = 1;
                        } else {
                            ctx.strokeStyle = `rgba(0, 0, 0, ${opacity * 0.05})`; // Very faint cross-group lines
                            ctx.lineWidth = 0.5;
                        }

                        ctx.moveTo(particles[i].x, particles[i].y);
                        ctx.lineTo(particles[j].x, particles[j].y);
                        ctx.stroke();
                    }
                }
            }
            animationFrameId = requestAnimationFrame(animate);
        };

        const handleMouseMove = (e: MouseEvent) => {
            mouse.x = e.clientX;
            mouse.y = e.clientY;
        };

        window.addEventListener('resize', resize);
        window.addEventListener('mousemove', handleMouseMove);

        resize();
        animate();

        return () => {
            window.removeEventListener('resize', resize);
            window.removeEventListener('mousemove', handleMouseMove);
            cancelAnimationFrame(animationFrameId);
        };
    }, []);

    return (
        <canvas
            ref={canvasRef}
            className="absolute inset-0 -z-10 pointer-events-none opacity-60"
        />
    );
}
