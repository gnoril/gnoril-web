"""
Coordinate-Aware Sentence Extractor

Extracts text from PDFs and EPUBs with sentence-level granularity,
preserving physical addresses (bounding boxes for PDF, CFI for EPUB).
"""

import json
import logging
import os
import re
from dataclasses import dataclass, asdict
from typing import List, Optional, Tuple
from xml.etree import ElementTree as ET

import fitz  # PyMuPDF
import spacy
from ebooklib import ITEM_DOCUMENT, epub
from bs4 import BeautifulSoup

logger = logging.getLogger(__name__)

# Load spaCy model - will download on first use
try:
    nlp = spacy.load("en_core_web_sm")
except OSError:
    logger.info("Downloading spaCy model...")
    import subprocess
    subprocess.run(["python", "-m", "spacy", "download", "en_core_web_sm"])
    nlp = spacy.load("en_core_web_sm")


@dataclass
class BoundingBox:
    """Represents a bounding box on a PDF page"""
    x0: float
    y0: float
    x1: float
    y1: float


@dataclass
class SentenceMetadata:
    """Metadata for a sentence with its physical location"""
    text: str
    # For PDFs
    page_number: Optional[int] = None
    bounding_boxes: Optional[List[BoundingBox]] = None
    # For EPUBs
    xhtml_path: Optional[str] = None
    char_offset: Optional[int] = None
    cfi: Optional[str] = None
    # Structural info (filled by structure_generator)
    chapter_name: Optional[str] = None
    hierarchy_level: Optional[int] = None
    
    def to_dict(self):
        """Convert to JSON-serializable dict"""
        d = asdict(self)
        if d['bounding_boxes']:
            d['bounding_boxes'] = [asdict(bb) for bb in self.bounding_boxes]
        return d


class PDFSentenceExtractor:
    """Extract sentences from PDF with bounding box coordinates"""
    
    def __init__(self, file_path: str):
        self.file_path = file_path
        self.doc = fitz.open(file_path)
    
    def extract(self) -> List[SentenceMetadata]:
        """Extract all sentences with their locations"""
        sentences = []
        
        for page_num in range(len(self.doc)):
            page = self.doc[page_num]
            page_sentences = self._extract_page_sentences(page, page_num + 1)
            sentences.extend(page_sentences)
        
        self.doc.close()
        return sentences
    
    def _extract_page_sentences(self, page: fitz.Page, page_num: int) -> List[SentenceMetadata]:
        """Extract sentences from a single page with bounding boxes"""
        # Get text blocks with coordinates
        blocks = page.get_text("dict", flags=fitz.TEXT_PRESERVE_WHITESPACE)["blocks"]
        
        # Build a list of (text, bbox) for each text span
        text_spans: List[Tuple[str, fitz.Rect]] = []
        
        for block in blocks:
            if block.get("type") != 0:  # Skip non-text blocks
                continue
            
            for line in block.get("lines", []):
                for span in line.get("spans", []):
                    text = span.get("text", "").strip()
                    if text:
                        bbox = fitz.Rect(span["bbox"])
                        text_spans.append((text, bbox))
        
        if not text_spans:
            return []
        
        # Concatenate all text for sentence splitting
        full_text = " ".join(t[0] for t in text_spans)
        
        # Use spaCy for sentence splitting
        doc = nlp(full_text)
        
        sentences = []
        char_offset = 0
        span_idx = 0
        current_span_offset = 0
        
        for sent in doc.sents:
            sent_text = sent.text.strip()
            if not sent_text:
                continue
            
            # Find bounding boxes for this sentence
            sent_bboxes = []
            sent_start = full_text.find(sent_text, char_offset)
            sent_end = sent_start + len(sent_text)
            
            # Map character positions to spans
            current_pos = 0
            for text, bbox in text_spans:
                span_start = current_pos
                span_end = current_pos + len(text) + 1  # +1 for space
                
                # Check if this span overlaps with our sentence
                if span_end > sent_start and span_start < sent_end:
                    sent_bboxes.append(BoundingBox(
                        x0=bbox.x0, y0=bbox.y0,
                        x1=bbox.x1, y1=bbox.y1
                    ))
                
                current_pos = span_end
                if current_pos >= sent_end:
                    break
            
            sentences.append(SentenceMetadata(
                text=sent_text,
                page_number=page_num,
                bounding_boxes=sent_bboxes if sent_bboxes else None
            ))
            
            char_offset = sent_end
        
        return sentences


class EPUBSentenceExtractor:
    """Extract sentences from EPUB with CFI (Canonical Fragment Identifier)"""
    
    def __init__(self, file_path: str):
        self.file_path = file_path
        self.book = epub.read_epub(file_path)
        self.spine_items = self._get_spine_order()
    
    def _get_spine_order(self) -> List[Tuple[int, str]]:
        """Get spine items in reading order with their index"""
        spine = self.book.spine
        items = []
        for idx, (item_id, _) in enumerate(spine):
            item = self.book.get_item_with_id(item_id)
            if item:
                items.append((idx + 1, item.get_name()))  # 1-indexed for CFI
        return items
    
    def extract(self) -> List[SentenceMetadata]:
        """Extract all sentences with CFI locations"""
        sentences = []
        
        for item in self.book.get_items():
            if item.get_type() != ITEM_DOCUMENT:
                continue
            
            item_path = item.get_name()
            spine_idx = self._get_spine_index(item_path)
            
            content = item.get_body_content().decode('utf-8', errors='ignore')
            item_sentences = self._extract_item_sentences(content, item_path, spine_idx)
            sentences.extend(item_sentences)
        
        return sentences
    
    def _get_spine_index(self, item_path: str) -> Optional[int]:
        """Get the spine index for a given item"""
        for idx, path in self.spine_items:
            if path == item_path or path.endswith(item_path):
                return idx
        return None
    
    def _extract_item_sentences(self, html_content: str, xhtml_path: str, 
                                 spine_idx: Optional[int]) -> List[SentenceMetadata]:
        """Extract sentences from XHTML content with CFI"""
        soup = BeautifulSoup(html_content, 'lxml')
        
        # Get all text nodes with their element path
        text_nodes = []
        self._collect_text_nodes(soup.body if soup.body else soup, [], text_nodes)
        
        sentences = []
        
        for element_path, text, char_offset_in_element in text_nodes:
            if not text.strip():
                continue
            
            # Use spaCy for sentence splitting
            doc = nlp(text)
            
            current_offset = 0
            for sent in doc.sents:
                sent_text = sent.text.strip()
                if not sent_text:
                    continue
                
                # Find offset within the text
                sent_start = text.find(sent_text, current_offset)
                if sent_start == -1:
                    sent_start = current_offset
                
                # Build CFI
                cfi = self._build_cfi(spine_idx, element_path, 
                                       char_offset_in_element + sent_start)
                
                sentences.append(SentenceMetadata(
                    text=sent_text,
                    xhtml_path=xhtml_path,
                    char_offset=char_offset_in_element + sent_start,
                    cfi=cfi
                ))
                
                current_offset = sent_start + len(sent_text)
        
        return sentences
    
    def _collect_text_nodes(self, element, path: List[Tuple[str, int]], 
                            results: List[Tuple[List, str, int]]):
        """Recursively collect text nodes with their element path"""
        if hasattr(element, 'name') and element.name:
            # Count siblings of same type for CFI step
            sibling_count = 1
            if element.parent:
                for sibling in element.parent.children:
                    if hasattr(sibling, 'name') and sibling.name == element.name:
                        if sibling is element:
                            break
                        sibling_count += 1
            
            current_path = path + [(element.name, sibling_count)]
            
            # Collect direct text content
            for idx, child in enumerate(element.children):
                if isinstance(child, str):
                    text = str(child)
                    if text.strip():
                        results.append((current_path.copy(), text, 0))
                elif hasattr(child, 'name'):
                    self._collect_text_nodes(child, current_path, results)
    
    def _build_cfi(self, spine_idx: Optional[int], element_path: List[Tuple[str, int]], 
                   char_offset: int) -> str:
        """
        Build a CFI (Canonical Fragment Identifier) per EPUB CFI spec.
        Format: epubcfi(/6/[spine_idx]!/4/[path...]:[char_offset])
        """
        if spine_idx is None:
            spine_idx = 1
        
        # Build path steps - each element gets step*2 for child enumeration
        path_parts = []
        for tag, idx in element_path:
            # Elements are numbered as even numbers in CFI (2, 4, 6, ...)
            step = idx * 2
            path_parts.append(str(step))
        
        # /6 = spine, spine_idx*2 = item in spine
        # !/4 = body element usually
        # Then path to text node
        # :[offset] = character offset
        
        spine_step = spine_idx * 2
        path_str = "/".join(path_parts) if path_parts else "4"
        
        cfi = f"epubcfi(/6/{spine_step}!/{path_str}:{char_offset})"
        
        return cfi


def extract_sentences(file_path: str) -> List[SentenceMetadata]:
    """
    Main entry point: extract sentences from a PDF or EPUB file.
    
    Returns a list of SentenceMetadata objects with physical locations.
    """
    file_lower = file_path.lower()
    
    if file_lower.endswith('.pdf'):
        extractor = PDFSentenceExtractor(file_path)
    elif file_lower.endswith('.epub'):
        extractor = EPUBSentenceExtractor(file_path)
    else:
        raise ValueError(f"Unsupported file type: {file_path}")
    
    return extractor.extract()


def save_enriched_data(sentences: List[SentenceMetadata], output_path: str, 
                        chapters: List = None, toc: List = None, metadata: dict = None):
    """Save enriched sentence data to JSON file
    
    Args:
        sentences: List of SentenceMetadata objects
        output_path: Path to save the JSON file
        chapters: Optional list of ChapterSummary objects
        toc: Optional list of TOCEntry objects
        metadata: Optional book metadata (title, author, etc.)
    """
    data = {
        "version": "2.0",
        "sentences": [s.to_dict() for s in sentences]
    }
    
    # Add metadata
    if metadata:
        data["metadata"] = metadata
    
    # Add chapters if provided
    if chapters:
        data["chapters"] = [c.to_dict() if hasattr(c, 'to_dict') else c for c in chapters]
        
    # Add TOC if provided
    if toc:
        data["toc"] = [asdict(t) if hasattr(t, '__dataclass_fields__') else t for t in toc]
    
    os.makedirs(os.path.dirname(output_path), exist_ok=True)
    
    with open(output_path, 'w', encoding='utf-8') as f:
        json.dump(data, f, indent=2, ensure_ascii=False)
    
    logger.info(f"Saved {len(sentences)} sentences to {output_path}")
    if chapters:
        logger.info(f"Included {len(chapters)} chapter summaries")
    if toc:
        logger.info(f"Included {len(toc)} TOC entries")
    return output_path
