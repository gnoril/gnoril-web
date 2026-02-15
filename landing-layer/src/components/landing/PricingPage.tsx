import { Check, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Navbar } from "./Navbar";
import { Footer } from "./Footer";
import { motion } from "framer-motion";

export function PricingPage() {
    return (
        <div className="min-h-screen bg-background text-foreground font-sans selection:bg-zinc-900 selection:text-white relative overflow-hidden">
            {/* Subtle Grid Background - adjusted for light mode */}
            <div className="absolute inset-0 bg-[linear-gradient(to_right,#0000000a_1px,transparent_1px),linear-gradient(to_bottom,#0000000a_1px,transparent_1px)] bg-[size:24px_24px] pointer-events-none" />
            <div className="absolute inset-0 bg-gradient-to-t from-background via-transparent to-background/50 pointer-events-none" />

            <Navbar />

            <main className="pt-40 pb-32 relative z-10">
                <div className="container px-4 mx-auto">
                    <div className="max-w-3xl mx-auto text-center mb-24">
                        <motion.h1
                            initial={{ opacity: 0, y: 20 }}
                            animate={{ opacity: 1, y: 0 }}
                            className="text-5xl md:text-7xl font-bold tracking-tight text-zinc-900 mb-8"
                        >
                            Simple, transparent pricing.
                        </motion.h1>
                        <motion.p
                            initial={{ opacity: 0, y: 20 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ delay: 0.1 }}
                            className="text-xl text-zinc-600 leading-relaxed max-w-2xl mx-auto"
                        >
                            Choose the plan that fits your research needs.
                        </motion.p>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-8 max-w-7xl mx-auto items-start">
                        {/* Free Tier */}
                        <PricingCard
                            title="Explorer"
                            price="$0"
                            period="/month"
                            description="Perfect for casual readers and thinkers."
                            features={[
                                "20 AI queries per 5 hours",
                                "2M tokens for book analysis",
                                "Unlimited notes & highlights",
                            ]}
                            buttonText="Start for Free"
                            buttonHref="https://app.gnoril.com/signup"
                            variant="outline"
                            delay={0.2}
                        />

                        {/* Pro Tier - Dark Card for Contrast */}
                        <PricingCard
                            title="Researcher"
                            price="$8.99"
                            period="/month"
                            description="For serious learners who need deep understanding."
                            features={[
                                "100 AI queries (5x Free)",
                                "5M tokens for book analysis",
                                "Unlimited notes & highlights",
                                "Persistent long-term memory",
                                "Advanced Graph Search",
                                "Agentic Note Taker",
                                "Fact Checking & Anchoring",
                            ]}
                            buttonText="Coming Soon"
                            buttonDisabled={true}
                            featured={true}
                            badge="Coming Soon"
                            delay={0.3}
                        />

                        {/* Enterprise Tier */}
                        <PricingCard
                            title="Organization"
                            price="Custom"
                            period=""
                            description="Collaborative knowledge management for teams."
                            features={[
                                "Everything in Researcher",
                                "Custom AI model fine-tuning",
                                "Team knowledge graph",
                                "SSO & Advanced Security",
                                "Dedicated Success Manager",
                            ]}
                            buttonText="Contact Sales"
                            buttonHref="mailto:sales@gnoril.com"
                            variant="outline"
                            delay={0.4}
                        />
                    </div>
                </div>
            </main>
            <div className="relative z-10 border-t border-zinc-200">
                <Footer className="bg-transparent" />
            </div>
        </div>
    );
}

function PricingCard({
    title,
    price,
    period,
    description,
    features,
    buttonText,
    buttonHref,
    buttonDisabled,
    variant = "default",
    featured = false,
    badge,
    delay = 0,
}: {
    title: string;
    price: string;
    period: string;
    description: string;
    features: string[];
    buttonText: string;
    buttonHref?: string;
    buttonDisabled?: boolean;
    variant?: "default" | "outline";
    featured?: boolean;
    badge?: string;
    delay?: number;
}) {
    return (
        <motion.div
            initial={{ opacity: 0, y: 40 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.6, delay }}
            className={`
                relative flex flex-col p-8 rounded-3xl border transition-all duration-300 group
                ${featured
                    ? "bg-zinc-900 border-zinc-800 shadow-2xl shadow-zinc-200"
                    : "bg-white border-zinc-200 hover:border-zinc-300 hover:shadow-lg hover:shadow-zinc-100"}
                ${featured ? "scale-105 z-10" : "hover:-translate-y-1"}
            `}
        >
            {featured && (
                <div className="absolute -top-3 left-1/2 -translate-x-1/2">
                    <span className="inline-flex items-center gap-1.5 px-4 py-1.5 bg-white text-black text-xs font-bold uppercase tracking-wider rounded-full shadow-lg border border-zinc-200">
                        <Sparkles className="w-3 h-3" />
                        {badge}
                    </span>
                </div>
            )}

            <div className="mb-8">
                <h3 className={`text-lg font-medium mb-4 ${featured ? "text-white" : "text-zinc-900"}`}>
                    {title}
                </h3>
                <div className="flex items-baseline gap-1 mb-4">
                    <span className={`text-5xl font-bold ${featured ? "text-white" : "text-zinc-900"}`}>
                        {price}
                    </span>
                    <span className="text-zinc-500 font-medium">{period}</span>
                </div>
                <p className={`text-sm leading-relaxed min-h-[40px] ${featured ? "text-zinc-400" : "text-zinc-600"}`}>
                    {description}
                </p>
            </div>

            <div className={`h-px w-full mb-8 ${featured ? "bg-zinc-800" : "bg-zinc-100"}`} />

            <ul className="flex-1 space-y-4 mb-8">
                {features.map((feature, i) => (
                    <li key={i} className={`flex items-start gap-3 text-sm transition-colors ${featured ? "text-zinc-300 group-hover:text-zinc-200" : "text-zinc-600 group-hover:text-zinc-900"}`}>
                        <div className={`mt-0.5 p-0.5 rounded-full ${featured ? "bg-white/10 text-white" : "bg-zinc-100 text-zinc-900"}`}>
                            <Check className="w-3 h-3" />
                        </div>
                        <span className="leading-tight">{feature}</span>
                    </li>
                ))}
            </ul>

            <Button
                variant={variant === "outline" ? "outline" : "default"}
                className={`
                    w-full py-6 text-base font-semibold rounded-xl transition-all duration-300
                    ${featured
                        ? "bg-white text-black hover:bg-zinc-200"
                        : variant === "outline"
                            ? "border-2 border-zinc-200 bg-transparent text-zinc-900 hover:bg-zinc-50 hover:border-zinc-300"
                            : "bg-zinc-900 text-white hover:bg-zinc-800 shadow-xl shadow-zinc-900/5"}
                `}
                disabled={buttonDisabled}
                asChild={!buttonDisabled}
            >
                {buttonDisabled ? (
                    <span className="opacity-70">{buttonText}</span>
                ) : (
                    <a href={buttonHref}>{buttonText}</a>
                )}
            </Button>
        </motion.div>
    );
}
