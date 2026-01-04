
import { Navbar } from "../landing/Navbar";
import { Footer } from "../landing/Footer";

export function TermsOfService() {
    return (
        <div className="min-h-screen font-sans text-foreground selection:bg-zinc-900 selection:text-white flex flex-col">
            <Navbar />
            <main className="flex-1 container mx-auto px-4 py-32 max-w-3xl">
                <h1 className="text-4xl font-bold mb-8">Terms and Conditions</h1>
                <div className="prose prose-zinc dark:prose-invert">
                    <p className="text-zinc-600 mb-8">Last updated: {new Date().toLocaleDateString()}</p>

                    <h2 className="text-2xl font-semibold mt-8 mb-4">1. Agreement to Terms</h2>
                    <p className="mb-4">
                        These Terms and Conditions constitute a legally binding agreement made between you, whether personally or on behalf of an entity ("you") and Gnoril ("we," "us" or "our"), concerning your access to and use of the Gnoril application and website.
                    </p>

                    <h2 className="text-2xl font-semibold mt-8 mb-4">2. Intellectual Property Rights</h2>
                    <p className="mb-4">
                        Unless otherwise indicated, the Site is our proprietary property and all source code, databases, functionality, software, website designs, audio, video, text, photographs, and graphics on the Site (collectively, the "Content") and the trademarks, service marks, and logos contained therein (the "Marks") are owned or controlled by us or licensed to us, and are protected by copyright and trademark laws and various other intellectual property rights.
                    </p>

                    <h2 className="text-2xl font-semibold mt-8 mb-4">3. User Representations</h2>
                    <p className="mb-4">
                        By using the Site, you represent and warrant that:
                    </p>
                    <ul className="list-disc pl-6 mb-4 space-y-2">
                        <li>All registration information you submit will be true, accurate, current, and complete.</li>
                        <li>You will maintain the accuracy of such information and promptly update such registration information as necessary.</li>
                        <li>You have the legal capacity and you agree to comply with these Terms and Conditions.</li>
                        <li>You are not a minor in the jurisdiction in which you reside.</li>
                    </ul>

                    <h2 className="text-2xl font-semibold mt-8 mb-4">4. Prohibited Activities</h2>
                    <p className="mb-4">
                        You may not access or use the Site for any purpose other than that for which we make the Site available. The Site may not be used in connection with any commercial endeavors except those that are specifically endorsed or approved by us.
                    </p>

                    <h2 className="text-2xl font-semibold mt-8 mb-4">5. Disclaimer</h2>
                    <p className="mb-4">
                        The site is provided on an as-is and as-available basis. You agree that your use of the site and our services will be at your sole risk. To the fullest extent permitted by law, we disclaim all warranties, express or implied, in connection with the site and your use thereof.
                    </p>
                </div>
            </main>
            <Footer />
        </div>
    );
}
