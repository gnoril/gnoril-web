import { BrowserRouter, Routes, Route } from "react-router-dom";
import { Navbar } from "./components/landing/Navbar";
import { Hero } from "./components/landing/Hero";
import { KnowledgeGraph } from "./components/landing/KnowledgeGraph";
import { LiveEditorPlayground } from "./components/landing/LiveEditorPlayground";
import { MemorySection } from "./components/landing/MemorySection";
import { FactCheckingSection } from "./components/landing/GroundedTruthSection";
import { CTASection } from "./components/landing/CTASection";
import { Footer } from "./components/landing/Footer";
import { PrivacyPolicy } from "./components/legal/PrivacyPolicy";
import { TermsOfService } from "./components/legal/TermsOfService";
import { PricingPage } from "./components/landing/PricingPage";

function LandingPage() {
  return (
    <div className="min-h-screen font-sans text-foreground selection:bg-zinc-900 selection:text-white">
      <Navbar />
      <main>
        <Hero />
        <KnowledgeGraph />
        <FactCheckingSection />
        <MemorySection />
        <LiveEditorPlayground />
        <CTASection />
      </main>
      <Footer />
    </div>
  );
}

function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<LandingPage />} />
        <Route path="/privacy" element={<PrivacyPolicy />} />
        <Route path="/terms" element={<TermsOfService />} />
        <Route path="/pricing" element={<PricingPage />} />
      </Routes>
    </BrowserRouter>
  );
}

export default App;
