
import { Link } from "react-router-dom";

export function Footer({ className = "bg-white" }: { className?: string }) {
    return (
        <footer className={`${className} py-12`}>
            <div className="container px-4 mx-auto">
                <div className="flex flex-col md:flex-row justify-between items-center gap-4 text-sm text-zinc-500">
                    <div>
                        © {new Date().getFullYear()} Gnoril. All rights reserved.
                    </div>
                    <div className="flex gap-6">
                        <Link to="/privacy" className="hover:text-zinc-900 transition-colors">Privacy Policy</Link>
                        <Link to="/terms" className="hover:text-zinc-900 transition-colors">Terms & Conditions</Link>
                    </div>
                </div>
            </div>
        </footer>
    );
}

