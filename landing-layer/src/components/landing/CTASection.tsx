import { motion } from "framer-motion";
import { ArrowRight } from "lucide-react";
import { WaveDivider } from "./WaveDivider";

export function CTASection() {
    return (
        <section id="join-waitlist" className="relative bg-zinc-950 py-64 overflow-hidden">
            {/* Top Wave (Transition from Light editor section) */}
            <WaveDivider fill="fill-zinc-50" position="top" duration={100} delay={-10} direction="right" />

            <div className="container px-4 mx-auto relative z-10">
                <div className="max-w-4xl mx-auto text-center">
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
                            Join the waitlist to be among the first to experience the AI that understands your entire library.
                        </p>

                        {/* Terminal Style Input */}
                        <div className="max-w-md mx-auto">
                            <div className="relative group">
                                <div className="absolute -inset-1 bg-gradient-to-r from-zinc-800 to-zinc-700 rounded-xl blur opacity-25 group-hover:opacity-50 transition duration-1000 group-hover:duration-200" />
                                <div className="relative flex items-center bg-zinc-900 border border-zinc-800 rounded-xl overflow-hidden p-1 select-none">

                                    <input
                                        type="email"
                                        placeholder="enter email..."
                                        className="w-full bg-transparent text-white font-mono text-sm py-3 px-1 focus:outline-none placeholder:text-zinc-700"
                                    />
                                    <button className="bg-white text-black px-6 py-2.5 rounded-lg font-bold text-sm hover:bg-zinc-200 transition-colors flex items-center gap-2 group/btn shrink-0">
                                        Join
                                        <ArrowRight className="w-4 h-4 group-hover/btn:translate-x-1 transition-transform" />
                                    </button>
                                </div>
                            </div>

                        </div>
                    </motion.div>
                </div>
            </div>

            {/* Bottom Wave (Transition to Footer) */}
            <WaveDivider fill="fill-white" position="bottom" duration={110} delay={-600} />
        </section>
    );
}
