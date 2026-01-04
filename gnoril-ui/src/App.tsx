import { Navbar } from "./components/landing/Navbar";
import { Hero } from "./components/landing/Hero";
import { FeatureLayout } from "./components/landing/FeatureLayout";
import { LiveEditorPlayground } from "./components/landing/LiveEditorPlayground";
import { KnowledgeGraph } from "./components/landing/KnowledgeGraph";
import { Footer } from "./components/landing/Footer";

function App() {
  return (
    <div className="min-h-screen font-sans text-foreground selection:bg-zinc-900 selection:text-white">
      <Navbar />
      <main>
        <Hero />
        <FeatureLayout />
        <LiveEditorPlayground />
        <KnowledgeGraph />
      </main>
      <Footer />
    </div>
  );
}

export default App;
