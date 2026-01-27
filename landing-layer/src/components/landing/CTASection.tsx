import { useState } from "react";
import { motion } from "framer-motion";
import { ArrowRight, Check, Loader2 } from "lucide-react";
import { WaveDivider } from "./WaveDivider";
import { sendWaitlistEmail } from "@/lib/email";

function WaitlistForm() {
    const [email, setEmail] = useState("");
    const [status, setStatus] = useState<"idle" | "loading" | "success" | "error">("idle");

    const handleSubmit = async () => {
        if (!email || !email.includes("@")) return;

        setStatus("loading");
        try {
            await sendWaitlistEmail(email);
            setStatus("success");
            setEmail("");
        } catch (error) {
            console.error(error);
            setStatus("error");
            setTimeout(() => setStatus("idle"), 3000);
        }
    };

    return (
        <div className="relative group">
            <div className="absolute -inset-1 bg-gradient-to-r from-zinc-800 to-zinc-700 rounded-xl blur opacity-25 group-hover:opacity-50 transition duration-1000 group-hover:duration-200" />
            <div className="relative flex items-center bg-zinc-900 border border-zinc-800 rounded-xl overflow-hidden p-1 select-none">
                <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder={status === "success" ? "You're on the list!" : "enter email..."}
                    disabled={status === "loading" || status === "success"}
                    onKeyDown={(e) => e.key === "Enter" && handleSubmit()}
                    className="w-full bg-transparent text-white font-mono text-sm py-3 px-1 focus:outline-none placeholder:text-zinc-700 disabled:opacity-50"
                />
                <button
                    onClick={handleSubmit}
                    disabled={status === "loading" || status === "success"}
                    className={`
                        bg-white text-black px-6 py-2.5 rounded-lg font-bold text-sm 
                        hover:bg-zinc-200 transition-all flex items-center gap-2 group/btn shrink-0
                        ${status === "success" ? "bg-green-500 hover:bg-green-400 text-black" : ""}
                        ${status === "error" ? "bg-red-500 hover:bg-red-400 text-white" : ""}
                    `}
                >
                    {status === "loading" ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                    ) : status === "success" ? (
                        <>
                            Joined <Check className="w-4 h-4" />
                        </>
                    ) : status === "error" ? (
                        <span>Retry</span>
                    ) : (
                        <>
                            Join
                            <ArrowRight className="w-4 h-4 group-hover/btn:translate-x-1 transition-transform" />
                        </>
                    )}
                </button>
            </div>
            {status === "error" && (
                <p className="absolute -bottom-6 left-0 text-xs text-red-500 font-mono">Failed to join. Please try again.</p>
            )}
        </div>
    );
}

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
                            <WaitlistForm />
                        </div>
                    </motion.div>
                </div>
            </div>

            {/* Bottom Wave (Transition to Footer) */}
            <WaveDivider fill="fill-white" position="bottom" duration={110} delay={-600} />
        </section>
    );
}
