
export interface StoredBook {
    id: string;
    title: string;
    author?: string;
    isbn?: string;
    coverImage?: string;
    lastOpened: number;
    data: string;
    fileType: 'epub' | 'pdf';
    progress?: number;
}

export interface BookMetadata {
    title: string;
    author?: string;
    isbn?: string;
    coverImage?: string;
    fileType: 'epub' | 'pdf';
}

export interface ReadingProgress {
    currentCfi: string;
    lastRead: number;
    scale?: number;
}

export interface TOCItem {
    id: string;
    label: string;
    href: string;
    subitems?: TOCItem[];
}
