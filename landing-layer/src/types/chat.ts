
export interface Message {
    id: string;
    role: 'user' | 'assistant';
    content: string;
    refs?: Record<string, string>;
    segments?: { text: string; cfiRange: string }[];
    sources?: Source[];
}

export interface Source {
    id: string;
    text: string;
    score?: number;
    fusion_score?: number;
    title?: string; // Optional title/metadata
}

export interface ChatSession {
    id: string;
    title: string;
    messages: Message[];
    createdAt: number;
    updatedAt: number;
}

export type TagPrefix = '@' | '#' | '%' | '&';

export interface TagInfo {
    prefix: TagPrefix;
    content: string;
    fullTag: string;
    ref?: string;
}

export type SearchMode =
    | 'none'
    | 'highlight'
    | 'chapter'
    | 'notes'
    | 'books'
    | 'context_menu'
    | 'external_notes'
    | 'external_highlights';

export interface SelectedSegment {
    text: string;
    cfiRange: string;
}
