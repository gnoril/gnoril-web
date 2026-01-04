export function Footer() {
    return (
        <footer className="bg-white border-t border-zinc-200 py-12">
            <div className="container px-4 mx-auto">
                {/* Two Column Layout - Moderate Spacing */}
                <div className="flex flex-col md:flex-row justify-between gap-16 mb-12 max-w-5xl mx-auto">

                    {/* Left Side - Product & Resources */}
                    <div className="grid grid-cols-2 gap-12">
                        <div>
                            <h4 className="text-xs font-semibold text-zinc-400 uppercase tracking-wider mb-3">Product</h4>
                            <ul className="space-y-2 text-sm text-zinc-600">
                                <li><a href="#overview" className="hover:text-zinc-900 transition-colors">Overview</a></li>
                                <li><a href="#" className="hover:text-zinc-900 transition-colors">Download</a></li>
                                <li><a href="#" className="hover:text-zinc-900 transition-colors">Pricing</a></li>
                            </ul>
                        </div>

                        <div>
                            <h4 className="text-xs font-semibold text-zinc-400 uppercase tracking-wider mb-3">Resources</h4>
                            <ul className="space-y-2 text-sm text-zinc-600">
                                <li><a href="#" className="hover:text-zinc-900 transition-colors">Documentation</a></li>
                                <li><a href="#" className="hover:text-zinc-900 transition-colors">Help Center</a></li>
                                <li><a href="#" className="hover:text-zinc-900 transition-colors">Changelog</a></li>
                            </ul>
                        </div>
                    </div>

                    {/* Right Side - Company & Legal */}
                    <div className="grid grid-cols-2 gap-12">
                        <div>
                            <h4 className="text-xs font-semibold text-zinc-400 uppercase tracking-wider mb-3">Company</h4>
                            <ul className="space-y-2 text-sm text-zinc-600">
                                <li><a href="#" className="hover:text-zinc-900 transition-colors">About</a></li>
                                <li><a href="#" className="hover:text-zinc-900 transition-colors">Blog</a></li>
                                <li><a href="#" className="hover:text-zinc-900 transition-colors">Roadmap</a></li>
                            </ul>
                        </div>

                        <div>
                            <h4 className="text-xs font-semibold text-zinc-400 uppercase tracking-wider mb-3">Legal</h4>
                            <ul className="space-y-2 text-sm text-zinc-600">
                                <li><a href="#" className="hover:text-zinc-900 transition-colors">Privacy</a></li>
                                <li><a href="#" className="hover:text-zinc-900 transition-colors">Terms</a></li>
                                <li><a href="#" className="hover:text-zinc-900 transition-colors">Security</a></li>
                            </ul>
                        </div>
                    </div>
                </div>

                {/* Bottom Bar */}
                <div className="pt-8 border-t border-zinc-100">
                    <div className="flex flex-col md:flex-row justify-between items-center gap-4 text-sm text-zinc-500">
                        <div>
                            © {new Date().getFullYear()} Gnoril. All rights reserved.
                        </div>
                        <div className="flex gap-4">
                            <a href="#" className="hover:text-zinc-900 transition-colors">Twitter</a>
                            <a href="#" className="hover:text-zinc-900 transition-colors">GitHub</a>
                            <a href="#" className="hover:text-zinc-900 transition-colors">Discord</a>
                        </div>
                    </div>
                </div>
            </div>
        </footer>
    );
}
