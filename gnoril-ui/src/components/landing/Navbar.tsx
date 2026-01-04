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
                <a href="#" className="text-sm font-medium text-muted-foreground hover:text-foreground hidden sm:block">
                    Documentation
                </a>
                <Button size="sm" className="hidden sm:inline-flex">
                    Start Studying
                </Button>
            </div>
        </motion.nav>
    );
}
