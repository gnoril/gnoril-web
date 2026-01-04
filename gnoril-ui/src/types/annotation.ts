
export type AnnotationType = 'highlight' | 'note';
export type HighlightStyle = 'background' | 'text' | 'underline' | 'strike';

export interface AnnotationRect {
    x: number;
    y: number;
    w: number;
    h: number;
}

export interface Annotation {
    cfiRange: string;
    type: AnnotationType;
    style?: HighlightStyle;
    color: string;
    note?: string;
    text?: string;
    chapter?: string;
    rects?: AnnotationRect[];
}

export interface SelectionMenuState {
    x: number;
    y: number;
    text: string;
    rects: AnnotationRect[];
}

export interface ActiveAnnotationState {
    x: number;
    y: number;
    data: Annotation;
}
