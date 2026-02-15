
import { motion } from "framer-motion";
import { WaveDivider } from "./WaveDivider";

export function CTASection() {
    return (
        <section id="join-waitlist" className="relative bg-zinc-950 py-64 overflow-hidden">
            {/* Top Wave (Transition from Light editor section) */}
            <WaveDivider fill="fill-zinc-50" position="top" duration={100} delay={-10} direction="right" />

            <div className="container px-4 mx-auto relative z-10">
                <div className="max-w-3xl mx-auto text-center">
                    <motion.div
                        initial={{ opacity: 0, y: 20 }}
                        whileInView={{ opacity: 1, y: 0 }}
                        viewport={{ once: true }}
                        transition={{ duration: 0.8 }}
                    >



                        <h2 className="text-4xl md:text-6xl font-bold tracking-tight text-white mb-6">
                            Ready to upgrade <br />
                            <span className="text-transparent bg-clip-text bg-gradient-to-r from-zinc-200 via-zinc-400 to-zinc-600">
                                your workspace?
                            </span>
                        </h2>

                        <p className="text-xl text-zinc-400 mb-12 max-w-2xl mx-auto font-light leading-relaxed">
                            Experience the AI that understands your entire library.
                        </p>

                        <div className="flex flex-col sm:flex-row items-center justify-center gap-4">
                            <a
                                href="/pricing"
                                className="inline-flex items-center justify-center rounded-xl text-sm font-bold transition-all focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50 bg-white text-black hover:bg-zinc-200 hover:scale-105 h-12 px-8 py-2 shadow-xl shadow-white/10"
                            >
                                Try for free
                            </a>
                        </div>
                    </motion.div>
                </div>
            </div>

            {/* Bottom Wave (Transition to Footer) */}
            <WaveDivider fill="fill-white" position="bottom" duration={110} delay={-600} />
        </section>
    );
}
