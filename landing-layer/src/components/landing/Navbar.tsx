import { motion } from "framer-motion";
import { CreditCard, LogIn } from "lucide-react";
import { Button } from "../ui/button";

export function Navbar() {
    return (
        <motion.nav
            initial={{ y: -20, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            className="fixed top-4 inset-x-4 max-w-4xl mx-auto z-50 flex items-center justify-between px-6 py-3 bg-background/80 backdrop-blur-md rounded-full border border-border/40 shadow-sm"
        >
            <a href="/" className="flex items-center gap-2 hover:opacity-80 transition-opacity">
                <img src="/d.png" alt="Gnoril Logo" className="w-8 h-8 rounded-full" />
                <span className="text-lg font-semibold tracking-tight">Gnoril</span>
            </a>

            <div className="flex items-center gap-4">
                <Button
                    variant="ghost"
                    size="sm"
                    asChild
                    className="text-muted-foreground hover:text-foreground hover:bg-accent hover:bg-opacity-50 transition-all rounded-full px-2 sm:px-4"
                >
                    <a href="/pricing" aria-label="Pricing">
                        <CreditCard className="w-5 h-5 sm:hidden" />
                        <span className="hidden sm:inline">Pricing</span>
                    </a>
                </Button>
                <Button
                    variant="outline"
                    size="sm"
                    className="px-2 sm:px-4"
                    asChild
                >
                    <a href="https://app.gnoril.com" target="_blank" rel="noopener noreferrer" aria-label="Login">
                        <LogIn className="w-5 h-5 sm:hidden" />
                        <span className="hidden sm:inline">Login</span>
                    </a>
                </Button>
            </div>
        </motion.nav>
    );
}
