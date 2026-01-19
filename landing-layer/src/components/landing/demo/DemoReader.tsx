
import { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useBookStore, useUIStore } from '@/stores';
import { ReaderLayout } from './reader/ReaderLayout';
import { ReaderHeader } from './reader/ReaderHeader';
import { TOCSidebar } from './reader/TOCSidebar';
import { ReaderSettings, type ReaderStyle } from './reader/ReaderSettings';
import { ChatSidebar } from './chat/ChatSidebar';
import { SelectionMenu } from './reader/SelectionMenu';
import { BookInfo } from './reader/BookInfo';
import type { TOCItem } from '@/types';

// --- Mock Content for Meditations ---
const MOCK_BOOK_ID = 'meditations-demo';
const MOCK_TOC: TOCItem[] = [
    { id: 'b1', label: 'Book I', href: 'b1' },
    { id: 'b2', label: 'Book II', href: 'b2' },
    { id: 'b3', label: 'Book III', href: 'b3' },
];

const MOCK_CONTENT: Record<string, string> = {
    'b1': `
        <h1>Book I</h1>
        <p>1. From my grandfather Verus I learned good morals and the government of my temper. From the reputation and remembrance of my father, modesty and a manly character. From my mother, piety and beneficence, and abstinence, not only from evil deeds, but even from evil thoughts; and further, simplicity in my way of living, far removed from the habits of the rich. From my great-grandfather, not to have frequented public schools, and to have had good teachers at home, and to know that on such things a man should spend liberally.</p>
        
        <p>2. From my tutor, to be neither a Pannonian nor a Syrian, nor a dabbler in such matters; and to have learned what becomes a youth, and to have written dialogues in my earlier youth, and to have desired a plank bed and skin, and whatever else of the kind belongs to the Grecian discipline.</p>
        
        <p>3. From Diognetus, not to busy myself about trifling things, and not to give credit to what was said by miracle-workers and jugglers about incantations and the driving away of daemons and such things; and not to breed quails for fighting, nor to give myself up to such passions; and to endure freedom of speech; and to have become intimate with philosophy; and to have heard first Bacchius, then Tandasis and Marcianus; and to have written dialogues when I was a youth; and to have desired a plank bed and skin, and whatever else of the kind belongs to the Grecian discipline.</p>
        
        <p>4. From Rusticus I received the impression that my character required improvement and discipline; and from him I learned not to be led astray to sophistic emulation, nor to writing on speculative matters, nor to delivering little hortatory orations, nor to showing myself off as a man who practises much discipline, or does benevolent acts in order to make a display; and to abstain from rhetoric, and poetry, and fine writing; and not to walk about in the house in my outdoor dress, nor to do other things of the kind; and to write my letters with simplicity, like the letter which Rusticus wrote from Sinuessa to my mother; and with respect to those who have offended me by words, or done me wrong, to be easily disposed to be pacified and reconciled, as soon as they have shown a readiness to be reconciled; and to read carefully, and not to be satisfied with a superficial understanding of a book; nor hastily to give my assent to those who talk overmuch; and I am indebted to him for being acquainted with the discourses of Epictetus, which he communicated to me out of his own collection.</p>
        
        <p>5. From Apollonius I learned freedom of will and undeviating steadiness of purpose; and to look to nothing else, not even for a moment, except to reason; and to be always the same, in sharp pains, on the occasion of the loss of a child, and in long illness; and to see clearly in a living example that the same man can be both most resolute and yielding, and not peevish in giving his instruction; and to have had before my eyes a man who clearly considered his experience and his skill in expounding philosophical principles as the smallest of his merits; and from him I learned how to receive from friends what are esteemed favours, without being either humbled by them or letting them pass unnoticed.</p>
        
        <p>6. From Sextus, a benevolent disposition, and the example of a family governed in a fatherly manner, and the idea of living conformably to nature; and gravity without affectation, and to look carefully after the interests of friends, and to tolerate ignorant persons and those who form opinions without consideration: he had the power of adapting himself to all men and to make himself acceptable; and besides this, he had the power of discovering and ordering, in an intelligent and methodical way, the principles necessary for life; and he never showed any sign of anger nor any other passion, but was entirely free from passion and yet full of affection; and he praised without loud noise, and he possessed much knowledge without ostentation.</p>
        
        <p>7. From Alexander the grammarian, to refrain from fault-finding, and not in a reproachful way to chide those who uttered any barbarous or solecistic or uncouth word, but dexterously to introduce the very expression which ought to have been used, and in the way of answer or affirmation or inquiry, or by some other elegant suggestion of the thing, to give a correction.</p>
        
        <p>8. From Fronto, to have observed the envy and duplicity and hypocrisy of a tyrant, and that generally those whom we call Patricians are in some respects rather deficient in paternal affection.</p>
        
        <p>9. From Alexander the Platonic, not to say to anyone that I have no leisure, nor to make such an excuse for declining any duty which I am called on to perform, by the necessities of the active life; and to be content with my lot, without murmuring at it.</p>
    `,
    'b2': `
        <h1>Book II</h1>
        <p>1. Begin the morning by saying to thyself, I shall meet with the busybody, the ungrateful, arrogant, deceitful, envious, unsocial. All these things happen to them by reason of their ignorance of what is good and evil. But I who have seen the nature of the good that it is beautiful, and of the bad that it is ugly, and the nature of him who does wrong, that it is akin to me, not [only] of the same blood or seed, but that it participates in [the same] intelligence and the same portion of the divinity, I can neither be injured by any of them, for no one can fix on me what is ugly, nor can I be angry with my kinsman, nor hate him. For we are made for co-operation, like feet, like hands, like eyelids, like the rows of the upper and lower teeth. To act against one another then is contrary to nature; and it is acting against one another to be vexed and to turn away.</p>
        
        <p>2. Whatever this is that I am, it is a little flesh and breath, and the ruling part. Throw away thy books; no longer distract thyself: it is not allowed; but as if thou wast now dying, despise the flesh; it is blood and bones and a network, a contexture of nerves, veins, and arteries. See the breath also, what kind of a thing it is, air, and not always the same, but every moment sent out and again sucked in. The third then is the ruling part. Consider thus: Thou art an old man; no longer let this be a slave, no longer be pulled by the strings like a puppet to unsocial movements, no longer be either dissatisfied with thy present lot, or shrink from the future.</p>
        
        <p>3. All that is from the gods is full of providence. That which is from fortune is not separated from nature or without an interweaving and involution with the things which are ordered by providence. From thence all things flow; and there is besides necessity, and that which is for the advantage of the whole universe, of which thou art a part. But that is good for every part of nature which the nature of the whole brings, and what serves to maintain this nature. Now the universe is preserved, as by the changes of the elements so by the changes of things compounded of the elements. Let these principles be enough for thee, let them always be fixed opinions. But cast away the thirst after books, that thou mayest not die murmuring, but cheerfully, truly, and from thy heart thankful to the gods.</p>
    `,
    'b3': `
        <h1>Book III</h1>
        <p>1. We ought to consider not only that our life is daily wasting away and a smaller part of it is left, but another thing also must be taken into the account, that if a man should live longer, it is quite uncertain whether the understanding will still continue sufficient for the comprehension of things, and retain the power of contemplation which strives to acquire the knowledge of the divine and the human. For if he shall begin to fall into dotage, perspiration and nutrition and imagination and appetite, and whatever else there is of the kind, will not fail; but the power of making use of ourselves, and filling up the measure of our duty, and clearly separating all appearances, and considering whether a man should now depart from life, and whatever else of the kind absolutely requires a disciplined reason, all this is already extinguished. We must then haste to the end, not only because we are daily nearer to death, but also because the conception of things and the understanding of them cease first.</p>
    `
};

export const DemoReader = () => {
    // Stores
    const { initializeBook, addAnnotation } = useBookStore();
    const {
        setChatSidebarOpen,
        isTocSidebarOpen, setTocSidebarOpen,
        sidebarWidth, setSidebarWidth,
        isSettingsOpen, setSettingsOpen,
        isBookInfoOpen, setBookInfoOpen
    } = useUIStore();

    // Local State
    const [currentHref, setCurrentHref] = useState('b1');
    const [settings, setSettings] = useState<ReaderStyle>({
        fontSize: 100,
        fontFamily: 'Merriweather, serif',
        margin: 20,
        flow: 'scrolled',
        spread: 'auto',
        lineHeight: 1.8,
        wordSpacing: 0,
        textAlign: 'justify',
        layoutLocked: false,
        highlightRounded: true,
        invertColors: false
    });

    // Selection State
    const [selection, setSelection] = useState<{ x: number, y: number, text: string } | null>(null);
    const contentRef = useRef<HTMLDivElement>(null);

    // Initialize Mock Data & Force Chat Open
    useEffect(() => {
        initializeBook(MOCK_BOOK_ID);
        setChatSidebarOpen(true);
    }, []);

    // Handle Selection
    useEffect(() => {
        let selectionClearTimer: ReturnType<typeof setTimeout> | null = null;

        const handleMouseUp = () => {
            // Small delay to let browser finalize selection
            setTimeout(() => {
                const sel = window.getSelection();
                if (sel && !sel.isCollapsed && sel.rangeCount > 0) {
                    const range = sel.getRangeAt(0);
                    const rect = range.getBoundingClientRect();
                    const text = sel.toString();

                    // Check if selection is within the reader content area
                    if (text.trim().length > 0 && contentRef.current?.contains(sel.anchorNode)) {
                        setSelection({
                            x: rect.left + rect.width / 2,
                            y: rect.top,
                            text,
                        });
                    }
                }
            }, 10);
        };

        const handleClick = (e: MouseEvent) => {
            const target = e.target as HTMLElement;

            // Don't clear if clicking on the selection menu
            if (target.closest('#selection-menu')) {
                return;
            }

            // Clear selection with a small delay when clicking elsewhere
            if (selectionClearTimer) window.clearTimeout(selectionClearTimer);
            selectionClearTimer = setTimeout(() => {
                const sel = window.getSelection();
                if (!sel || sel.isCollapsed) {
                    setSelection(null);
                }
            }, 100);
        };

        document.addEventListener('mouseup', handleMouseUp);
        document.addEventListener('click', handleClick);

        return () => {
            document.removeEventListener('mouseup', handleMouseUp);
            document.removeEventListener('click', handleClick);
            if (selectionClearTimer) window.clearTimeout(selectionClearTimer);
        };
    }, []);

    // Selection Actions
    const handleHighlight = (color: string, _style: 'background' | 'text' | 'underline' | 'strike') => {
        if (!selection) return;

        const cfiRange = `cfi-${Date.now()}`;

        addAnnotation(MOCK_BOOK_ID, {
            cfiRange,
            text: selection.text,
            color,
            type: 'highlight',
            chapter: MOCK_TOC.find(t => t.href === currentHref)?.label
        });

        window.getSelection()?.removeAllRanges();
        setSelection(null);
    };

    const handleAddNote = (note: string, color: string) => {
        if (!selection) return;
        addAnnotation(MOCK_BOOK_ID, {
            cfiRange: `cfi-${Date.now()}`,
            text: selection.text,
            color,
            note,
            type: 'note',
            chapter: MOCK_TOC.find(t => t.href === currentHref)?.label
        });
        setSelection(null);
    };

    // Render Content
    const renderContent = () => {
        const html = MOCK_CONTENT[currentHref] || '<p>Content not found</p>';

        return (
            <div
                ref={contentRef}
                className={`prose ${settings.invertColors ? 'prose-invert' : ''} max-w-none mx-auto py-12 px-8 transition-all duration-300 min-h-full`}
                style={{
                    fontSize: `${settings.fontSize}%`,
                    fontFamily: settings.fontFamily,
                    lineHeight: settings.lineHeight,
                    textAlign: settings.textAlign,
                    maxWidth: settings.spread === 'none' ? '600px' : '800px',
                    // Logic:
                    // If Invert Mode (Dark): White BG + Black Text -> Inverted to Black BG + White Text.
                    // If Normal Mode (Light): Ivory BG + Dark Gray Text.
                    filter: settings.invertColors ? 'invert(1) hue-rotate(180deg)' : 'none',
                    backgroundColor: '#ffffff', // Force white
                    color: settings.invertColors ? '#000000' : '#1a1a1a',
                    padding: `${settings.margin}px`,
                    boxShadow: settings.invertColors ? 'none' : '0 4px 20px rgba(0,0,0,0.05)', // Subtle shadow for paper pages
                }}
                dangerouslySetInnerHTML={{ __html: html }}
            />
        );
    };

    return (
        <ReaderLayout
            header={
                <ReaderHeader
                    title="Meditations"
                    subtitle={MOCK_TOC.find(t => t.href === currentHref)?.label}
                    progress={Math.round(((MOCK_TOC.findIndex(t => t.href === currentHref) + 1) / MOCK_TOC.length) * 100)}
                    coverUrl="/meditations.png"
                    onClose={() => console.log('Close')}
                    onToggleSettings={() => setSettingsOpen(!isSettingsOpen)}
                    onToggleTOC={() => setTocSidebarOpen(!isTocSidebarOpen)}
                    onTitleClick={() => setBookInfoOpen(true)}
                    isTocOpen={isTocSidebarOpen}
                />
            }
            sidebar={
                <ChatSidebar
                    toc={MOCK_TOC}
                    onNavigate={(href) => setCurrentHref(href)}
                    currentBookId={MOCK_BOOK_ID}
                    bookTitle="Meditations"
                />
            }
            settings={
                <ReaderSettings
                    settings={settings}
                    onSettingsChange={setSettings}
                    isOpen={isSettingsOpen}
                    onOpenChange={setSettingsOpen}
                />
            }
            toc={
                <TOCSidebar
                    toc={MOCK_TOC}
                    isOpen={isTocSidebarOpen}
                    onToggle={() => setTocSidebarOpen(!isTocSidebarOpen)}
                    onNavigate={(href) => { setCurrentHref(href); setTocSidebarOpen(false); }}
                    currentSpineIndex={MOCK_TOC.findIndex(t => t.href === currentHref)}
                    getSpineIndexByHref={(href) => MOCK_TOC.findIndex(t => t.href === href)}
                />
            }
            externalDialog={null}
            isSidebarOpen={true} // Force layout sidebar open
            sidebarWidth={sidebarWidth}
            onSidebarResize={setSidebarWidth}
            content={
                <div className="h-full overflow-y-auto bg-white relative scroll-smooth no-scrollbar">
                    {selection && createPortal(
                        <SelectionMenu
                            x={selection.x}
                            y={selection.y}
                            onHighlight={handleHighlight}
                            onAddNote={handleAddNote}
                            onAddToChat={() => setChatSidebarOpen(true)}
                            onClose={() => setSelection(null)}
                        />,
                        document.body
                    )}

                    <BookInfo
                        metadata={{
                            title: 'Meditations',
                            creator: 'Marcus Aurelius',
                            description: 'Written in Greek by the only Roman emperor who was also a philosopher, without any intention of publication, the Meditations of Marcus Aurelius offer a remarkable series of challenging spiritual reflections and exercises developed as the emperor struggled to understand himself and make sense of the universe.',
                            pubdate: '180 AD',
                            publisher: 'Public Domain',
                            language: 'English',
                            subject: ['Philosophy', 'Stoicism', 'Classics']
                        }}
                        coverUrl="/meditations.png"
                        isOpen={isBookInfoOpen}
                        onOpenChange={setBookInfoOpen}
                    />

                    {renderContent()}
                </div>
            }
        />
    );
};
