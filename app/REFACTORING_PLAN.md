# Gnoril Refactoring Plan

## Executive Summary

The codebase has grown organically and several components have become monolithic. This plan outlines a systematic approach to break them into smaller, reusable, and testable modules.

---

## Current State Analysis

| Component | Lines | Issues |
|-----------|-------|--------|
| `ChatSidebar.tsx` | 3138 | Handles chat, notes, highlights, search, mentions, rendering - too many responsibilities |
| `EpubReader.tsx` | 1213 | Combines rendering, navigation, annotations, settings, sidebar management |
| `Library.tsx` | 839 | Mixes book management, file upload, views, settings |
| `PdfReader.tsx` | 722 | Duplicates logic from EpubReader, could share abstractions |

---

## Phase 1: Extract Shared Hooks (Priority: High)

### 1.1 `useReaderControls` Hook
**Extract from:** `EpubReader.tsx`, `PdfReader.tsx`

```typescript
// src/hooks/useReaderControls.ts
interface UseReaderControlsOptions {
  onClose: () => void;
  onNavigate: (direction: 'prev' | 'next') => void;
}

export function useReaderControls(options: UseReaderControlsOptions) {
  // Keyboard navigation (arrow keys, escape)
  // Focus management (ignore when in input fields)
  // Zoom controls (for PDF)
}
```

**Benefits:** DRY principle, consistent keyboard behavior across readers.

---

### 1.2 `useSidebarResize` Hook
**Extract from:** `EpubReader.tsx`, `PdfReader.tsx`

```typescript
// src/hooks/useSidebarResize.ts
export function useSidebarResize(initialWidth: number, minWidth: number, maxWidthRatio: number) {
  const [width, setWidth] = useState(initialWidth);
  const [isResizing, setIsResizing] = useState(false);
  // Mouse event handlers
  return { width, isResizing, startResizing };
}
```

---

### 1.3 `useAnnotations` Hook
**Extract from:** Both readers

```typescript
// src/hooks/useAnnotations.ts
export function useAnnotations(bookId: string) {
  // CRUD operations for annotations
  // Selection menu state
  // Active annotation popup state
  return { annotations, addHighlight, addNote, deleteAnnotation, ... };
}
```

---

## Phase 2: ChatSidebar Decomposition (Priority: Critical)

The `ChatSidebar.tsx` (3138 lines) should be split into:

### 2.1 New Directory Structure
```
src/components/chat/
├── ChatSidebar.tsx          # Main container (~200 lines)
├── ChatView.tsx             # Chat messages & input (~400 lines)
├── NotesView.tsx            # Notes list & editor (~300 lines)
├── HighlightsView.tsx       # Highlights list (~200 lines)
├── ChatInput/
│   ├── ChatInput.tsx        # Main input component
│   ├── MentionSearch.tsx    # @, #, %, & search popover
│   ├── AttachedImages.tsx   # Image attachments preview
│   └── SelectedSegments.tsx # Attached text segments
├── MessageList/
│   ├── MessageList.tsx      # Scrollable message container
│   ├── MessageBubble.tsx    # Single message rendering
│   └── TagRenderer.tsx      # Clickable tag rendering
├── SessionManager/
│   ├── SessionList.tsx      # Session dropdown/list
│   └── SessionItem.tsx      # Single session row
└── hooks/
    ├── useChatInput.ts      # Input state & handlers
    ├── useMentionSearch.ts  # Search mode & results
    └── useSessionManager.ts # Session CRUD
```

### 2.2 Extraction Order
1. **Extract `MessageBubble.tsx`** - Render individual messages with tags
2. **Extract `TagRenderer.tsx`** - Handle clickable @, #, %, & tags
3. **Extract `MentionSearch.tsx`** - The search popover for mentions
4. **Extract `ChatInput.tsx`** - The textarea with rich input handling
5. **Extract `SessionList.tsx`** - Session management dropdown
6. **Extract `NotesView.tsx`** - The notes tab content
7. **Extract `HighlightsView.tsx`** - The highlights tab content
8. **Refactor `ChatSidebar.tsx`** - Import and compose above

---

## Phase 3: Reader Abstraction (Priority: Medium)

### 3.1 Shared Reader Shell
```
src/components/reader/
├── ReaderShell.tsx          # Common layout (header, sidebar slot, main area)
├── ReaderHeader.tsx         # Title, progress, controls
├── ReaderControls.tsx       # Settings, TOC, Chat buttons
├── NavigationButtons.tsx    # Prev/Next arrows
└── LinkConfirmDialog.tsx    # (already exists, move here)
```

### 3.2 Specialized Renderers
```
src/components/reader/
├── EpubRenderer.tsx         # epub.js specific rendering
└── PdfRenderer.tsx          # react-pdf specific rendering
```

### 3.3 Unified Reader Component
```typescript
// src/components/reader/Reader.tsx
export function Reader({ bookId, bookType, data }: ReaderProps) {
  return (
    <ReaderShell>
      {bookType === 'epub' ? (
        <EpubRenderer data={data} />
      ) : (
        <PdfRenderer data={data} />
      )}
    </ReaderShell>
  );
}
```

---

## Phase 4: Library Cleanup (Priority: Low)

### 4.1 Extract Components
```
src/pages/Library/
├── index.tsx                # Main Library component
├── BookGrid.tsx             # Grid view of books
├── BookList.tsx             # List view of books
├── BookCard.tsx             # Individual book card
├── FileDropzone.tsx         # Drag & drop upload area
├── LibrarySidebar.tsx       # Left navigation
├── LibraryHeader.tsx        # Search, filters, profile
└── SettingsModal.tsx        # Settings panel
```

---

## Phase 5: State Management Cleanup (Priority: Medium)

### 5.1 Split Stores
```
src/stores/
├── bookStore.ts             # Book data (notes, annotations, progress)
├── uiStore.ts               # UI state (sidebar, view mode) - already exists
├── chatStore.ts             # Chat sessions & messages (extract from bookStore)
└── settingsStore.ts         # User preferences (theme, reader config)
```

### 5.2 Create Selectors
```typescript
// src/stores/selectors.ts
export const useCurrentBookAnnotations = () => {
  const bookId = useBookStore(s => s.currentBookId);
  return useBookStore(s => s.books[bookId]?.annotations || []);
};
```

---

## Phase 6: Type Definitions (Priority: Medium)

### 6.1 Centralize Types
```
src/types/
├── book.ts                  # Book, StoredBook, BookData
├── annotation.ts            # Annotation, HighlightStyle
├── chat.ts                  # ChatSession, Message, Tag
├── reader.ts                # ReaderSettings, TOCItem
└── index.ts                 # Re-exports
```

---

## Implementation Order

### Sprint 1: Foundation (1-2 days)
- [ ] Create `src/hooks/` directory
- [ ] Extract `useReaderControls` hook
- [ ] Extract `useSidebarResize` hook
- [ ] Create `src/types/` with centralized types

### Sprint 2: ChatSidebar Part 1 (2-3 days)
- [ ] Create `src/components/chat/` directory
- [ ] Extract `MessageBubble.tsx`
- [ ] Extract `TagRenderer.tsx`
- [ ] Extract `MentionSearch.tsx`

### Sprint 3: ChatSidebar Part 2 (2-3 days)
- [ ] Extract `ChatInput.tsx`
- [ ] Extract `SessionList.tsx`
- [ ] Extract `NotesView.tsx`
- [ ] Extract `HighlightsView.tsx`
- [ ] Refactor main `ChatSidebar.tsx`

### Sprint 4: Reader Abstraction (2-3 days)
- [ ] Create `src/components/reader/` directory
- [ ] Extract `ReaderHeader.tsx`
- [ ] Extract `ReaderControls.tsx`
- [ ] Create shared `ReaderShell.tsx`
- [ ] Refactor `EpubReader.tsx` and `PdfReader.tsx`

### Sprint 5: Library & Polish (1-2 days)
- [ ] Break down `Library.tsx`
- [ ] Clean up stores
- [ ] Add documentation

---

## Risks & Mitigations

| Risk | Mitigation |
|------|------------|
| Breaking existing functionality | Write tests before refactoring each component |
| Prop drilling after extraction | Use React Context for deeply shared state |
| Performance regression | Profile before/after, use React.memo where needed |
| Merge conflicts | Work on isolated branches, refactor one component at a time |

---

## Definition of Done

Each extracted component should:
1. Have a single, clear responsibility
2. Be < 300 lines of code
3. Have explicit TypeScript props interface
4. Be importable and testable in isolation
5. Not directly access localStorage (use stores)

---

## Next Steps

1. **Approve this plan** - Review and confirm priorities
2. **Start Sprint 1** - Foundation work
3. **Iterative extraction** - One component at a time with testing
