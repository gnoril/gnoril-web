import { motion } from "framer-motion";
import { Button } from "../ui/button";

export function Navbar() {
    return (
        <motion.nav
            initial={{ y: -20, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            className="fixed top-0 left-0 right-0 z-50 flex items-center justify-between px-6 py-4 bg-background/80 backdrop-blur-md"
        >
            <div className="flex items-center gap-2">
                <img src="/d.png" alt="Gnoril Logo" className="w-8 h-8 rounded-full" />
                <span className="text-lg font-semibold tracking-tight">Gnoril</span>
            </div>

            <div className="flex items-center gap-4">
                <Button
                    variant="outline"
                    size="sm"
                    className="hidden sm:inline-flex"
                    asChild
                >
                    <a href="https://dev-app.gnoril.com" target="_blank" rel="noopener noreferrer">
                        Login
                    </a>
                </Button>
                <Button
                    variant="default"
                    size="sm"
                    className="hidden sm:inline-flex bg-black text-white hover:bg-black/90"
                    onClick={() => {
                        document.getElementById('join-waitlist')?.scrollIntoView({ behavior: 'smooth' });
                    }}
                >
                    Join Waitlist
                </Button>
            </div>
        </motion.nav>
    );
}
