import { SemanticPlayground } from "./SemanticPlayground";

export function FeatureLayout() {
    return (
        <section id="features" className="pt-48 pb-24 bg-zinc-950 relative overflow-hidden">
            {/* Dark theme for high contrast abstract feel */}
            <div className="absolute inset-0 bg-[url('/noise.png')] opacity-5 mix-blend-overlay"></div>

            <div className="container px-4 mx-auto max-w-6xl relative z-10">
                <div className="text-center mb-12">
                    <h2 className="text-3xl md:text-6xl font-bold tracking-tight mb-6 text-white">
                        <span className="text-transparent bg-clip-text bg-gradient-to-r from-zinc-200 to-zinc-500">
                            Engage with Context
                        </span>
                    </h2>
                    <p className="text-zinc-400 max-w-2xl mx-auto text-lg font-light">
                        Gnoril turns your keyboard into a control center for your knowledge.
                        Use contextual triggers to direct the AI's attention.
                    </p>
                </div>

                {/* Interactive Playground */}
                <SemanticPlayground />
            </div>
        </section >
    );
}

