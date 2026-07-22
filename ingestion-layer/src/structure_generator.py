"""
Structural Anchor & TOC Generator

Analyzes document structure to create a hierarchy with chapter names.
Uses header detection for structured documents and LLM fallback for headerless ones.
"""

import logging
import os
import re
from dataclasses import dataclass
from typing import List, Optional, Tuple

import fitz  # PyMuPDF
from google import genai

from .sentence_extractor import SentenceMetadata

logger = logging.getLogger(__name__)


@dataclass
class TOCEntry:
    """A Table of Contents entry"""

    title: str
    level: int  # 1 = chapter, 2 = section, etc.
    sentence_index: int  # Index of first sentence in this section
    index: int = 0  # Sequential index
    cfi: Optional[str] = None  # EPUB CFI
    page_number: Optional[int] = None  # PDF Page number


@dataclass
class DocumentSkeleton:
    """The document's structure"""

    toc: List[TOCEntry]
    total_sentences: int


@dataclass
class ChapterSummary:
    """Summary information for a chapter"""

    chapter_name: str
    sentence_start: int
    sentence_end: int
    summary: str
    key_characters: List[str]
    key_events: List[str]

    def to_dict(self) -> dict:
        return {
            "name": self.chapter_name,
            "sentence_start": self.sentence_start,
            "sentence_end": self.sentence_end,
            "summary": self.summary,
            "key_characters": self.key_characters,
            "key_events": self.key_events,
        }


class PDFStructureAnalyzer:
    """Analyze PDF structure by examining font sizes"""

    def __init__(self, file_path: str):
        self.file_path = file_path

    def detect_headers(
        self, sentences: List[SentenceMetadata]
    ) -> List[Tuple[int, int, str]]:
        """
        Detect headers based on font size.
        Returns list of (sentence_index, hierarchy_level, header_text)
        """
        doc = fitz.open(self.file_path)

        # First pass: collect font sizes
        font_sizes = []
        for page in doc:
            blocks = page.get_text("dict")["blocks"]
            for block in blocks:
                if block.get("type") != 0:
                    continue
                for line in block.get("lines", []):
                    for span in line.get("spans", []):
                        font_sizes.append(span.get("size", 12))

        doc.close()

        if not font_sizes:
            return []

        # Calculate size thresholds
        avg_size = sum(font_sizes) / len(font_sizes)
        max_size = max(font_sizes)

        # Headers are typically larger than average
        h1_threshold = avg_size * 1.4  # 40% larger = H1
        h2_threshold = avg_size * 1.2  # 20% larger = H2

        headers = []
        doc = fitz.open(self.file_path)
        sentence_idx = 0

        for page_num, page in enumerate(doc):
            blocks = page.get_text("dict")["blocks"]

            for block in blocks:
                if block.get("type") != 0:
                    continue

                for line in block.get("lines", []):
                    line_text = ""
                    line_max_size = 0
                    is_bold = False

                    for span in line.get("spans", []):
                        text = span.get("text", "").strip()
                        size = span.get("size", 12)
                        flags = span.get("flags", 0)

                        line_text += text + " "
                        line_max_size = max(line_max_size, size)
                        if flags & 2**4:  # Bold flag
                            is_bold = True

                    line_text = line_text.strip()

                    # Determine if this is a header
                    if line_max_size >= h1_threshold or (
                        is_bold and line_max_size >= h2_threshold
                    ):
                        # This looks like a header
                        level = 1 if line_max_size >= h1_threshold else 2

                        # Find matching sentence
                        for i, sent in enumerate(
                            sentences[sentence_idx:], start=sentence_idx
                        ):
                            if line_text in sent.text or sent.text in line_text:
                                headers.append((i, level, sent.text))
                                sentence_idx = i + 1
                                break

        doc.close()
        return headers


class EPUBStructureAnalyzer:
    """Analyze EPUB structure using the native Table of Contents"""

    def __init__(self, file_path: str):
        self.file_path = file_path

    def detect_headers(
        self, sentences: List[SentenceMetadata]
    ) -> List[Tuple[int, int, str]]:
        """
        Extract TOC from EPUB's native navigation and map to sentences.
        Uses LLM to create accurate xhtml_path -> chapter name mapping.
        Returns list of (sentence_index, hierarchy_level, chapter_title)
        """
        from ebooklib import epub, ITEM_NAVIGATION

        book = epub.read_epub(self.file_path)
        headers = []

        # First try: Parse toc.xhtml directly for accurate titles
        toc_entries = self._parse_toc_xhtml(book)

        if not toc_entries:
            # Fallback: Use ebooklib's TOC parsing
            logger.info("Direct TOC parsing failed, using ebooklib's TOC")
            toc = book.toc
            logger.info(
                f"Raw EPUB TOC type: {type(toc)}, length: {len(toc) if toc else 0}"
            )
            toc_entries = {}
            self._parse_toc_items(toc, toc_entries, level=1)

        logger.info(f"Extracted {len(toc_entries)} TOC entries from EPUB")

        if not toc_entries:
            logger.warning(
                "No TOC entries found, falling back to HTML heading detection"
            )
            return self._detect_headers_from_html(sentences, book)

        # Get unique xhtml_paths from sentences
        unique_paths = set()
        for sent in sentences:
            path = getattr(sent, "xhtml_path", None)
            if path:
                unique_paths.add(path)

        logger.info(f"Found {len(unique_paths)} unique xhtml_paths in sentences")

        # Use LLM to create the mapping
        xhtml_to_chapter = self._create_llm_chapter_mapping(
            toc_entries, list(unique_paths)
        )

        if not xhtml_to_chapter:
            logger.warning("LLM mapping failed, using direct path matching")
            xhtml_to_chapter = self._fallback_path_matching(toc_entries, unique_paths)

        logger.info(f"Final mapping has {len(xhtml_to_chapter)} entries")

        # Enrich sentences with chapter names (forward-filling across unlabeled continuation files)
        matched_count = 0
        forward_filled_count = 0
        last_chapter_info = None
        for sent in sentences:
            xhtml_path = getattr(sent, "xhtml_path", None)
            chapter_info = xhtml_to_chapter.get(xhtml_path) if xhtml_path else None
            if chapter_info:
                title, level = chapter_info
                sent.chapter_name = title
                sent.hierarchy_level = level
                last_chapter_info = chapter_info
                matched_count += 1
            elif last_chapter_info:
                title, level = last_chapter_info
                sent.chapter_name = title
                sent.hierarchy_level = level
                forward_filled_count += 1

        logger.info(
            f"Enriched {matched_count}/{len(sentences)} sentences directly "
            f"(+{forward_filled_count} forward-filled) with chapter names"
        )

        # Build headers list for TOC (find first sentence of each chapter)
        seen_chapters = set()
        for i, sent in enumerate(sentences):
            chapter = getattr(sent, "chapter_name", None)
            if chapter and chapter not in seen_chapters:
                level = getattr(sent, "hierarchy_level", 1)
                headers.append((i, level, chapter))
                seen_chapters.add(chapter)

        logger.info(f"Total unique chapters found: {len(headers)}")

        headers.sort(key=lambda x: x[0])
        return headers

    def _parse_toc_xhtml(self, book) -> dict:
        """
        Directly parse toc.xhtml or nav.xhtml to get accurate chapter titles.
        Returns dict of href -> (title, level)
        """
        from ebooklib import ITEM_NAVIGATION
        from bs4 import BeautifulSoup

        result = {}

        # Find the navigation document (toc.xhtml or nav.xhtml)
        nav_item = None
        for item in book.get_items():
            if item.get_type() == ITEM_NAVIGATION:
                nav_item = item
                break
            # Also check by filename
            if item.get_name() and (
                "toc.xhtml" in item.get_name() or "nav.xhtml" in item.get_name()
            ):
                nav_item = item
                break

        if not nav_item:
            logger.warning("No navigation document found in EPUB")
            return {}

        try:
            content = nav_item.get_content().decode("utf-8", errors="ignore")
            soup = BeautifulSoup(content, "lxml")

            # Find the main TOC nav element
            toc_nav = soup.find("nav", {"epub:type": "toc"}) or soup.find(
                "nav", id="toc"
            )
            if not toc_nav:
                toc_nav = soup.find("nav")

            if not toc_nav:
                logger.warning("No <nav> element found in TOC document")
                return {}

            # Parse all links recursively
            self._parse_nav_links(toc_nav, result, level=1)

            logger.info(f"Parsed {len(result)} entries from toc.xhtml directly")
            if result:
                sample = list(result.items())[:5]
                logger.info(f"Sample TOC entries: {sample}")

            return result

        except Exception as e:
            logger.error(f"Error parsing toc.xhtml: {e}")
            return {}

    def _parse_nav_links(self, element, result: dict, level: int):
        """Recursively parse nav links from TOC HTML"""
        from bs4 import NavigableString

        # Find all list items in this level
        for li in element.find_all("li", recursive=False):
            # Find the link in this list item
            link = li.find("a", recursive=False)
            if not link:
                # Check for direct child ol that contains nested items
                nested_ol = li.find("ol", recursive=False)
                if nested_ol:
                    self._parse_nav_links(nested_ol, result, level)
                continue

            href = link.get("href", "").split("#")[0]  # Remove fragment

            # Get full text content, handling nested spans
            title = link.get_text(strip=True)

            if href and title:
                # Prepend 'text/' if not present (some EPUBs have relative paths)
                if not href.startswith("text/") and not href.startswith("/"):
                    href = "text/" + href
                result[href] = (title, level)
                logger.debug(f"TOC entry: {href} -> '{title}' (level {level})")

            # Check for nested ol (sub-chapters)
            nested_ol = li.find("ol", recursive=False)
            if nested_ol:
                self._parse_nav_links(nested_ol, result, level + 1)

        # Also check for direct ol children (for starting at nav level)
        for ol in element.find_all("ol", recursive=False):
            self._parse_nav_links(ol, result, level)

    def _create_llm_chapter_mapping(
        self, toc_entries: dict, xhtml_paths: List[str]
    ) -> dict:
        """Use LLM to create accurate xhtml_path -> chapter mapping"""
        import json

        # Format TOC for LLM
        toc_list = []
        for href, (title, level) in toc_entries.items():
            if title:  # Skip None titles
                toc_list.append({"href": href, "title": title, "level": level})

        if not toc_list:
            return {}

        prompt = f"""You are analyzing an EPUB book structure. Match each content file path to its chapter name from the Table of Contents.

TABLE OF CONTENTS (from EPUB):
{json.dumps(toc_list, indent=2)}

CONTENT FILE PATHS (xhtml files containing the actual text):
{json.dumps(sorted(xhtml_paths), indent=2)}

Create a JSON mapping where:
- Keys are the exact xhtml_paths from the CONTENT FILE PATHS list
- Values are objects with "title" (the chapter name) and "level" (1 for chapters, 2 for sections)

Rules:
1. Match by filename pattern (e.g., "chapter-1.xhtml" -> chapter 1 in TOC)
2. Files like "chapter-1.xhtml" should map to the first chapter, "chapter-2.xhtml" to the second, etc.
3. Look at the TOC href patterns to understand the naming convention
4. Some paths may not have a chapter match - exclude them from the output
5. Use the actual chapter titles from the TOC, not generic names

Respond with ONLY valid JSON, no explanation. Example format:
{{"text/chapter-1.xhtml": {{"title": "I. The Cyclone", "level": 1}}, "text/chapter-2.xhtml": {{"title": "II. The Council with the Munchkins", "level": 1}}}}"""

        try:
            logger.info("[EPUB TOC] Creating GenAI client...")
            client = genai.Client(
                api_key=os.environ.get("GEMINI_API_KEY")
            )
            logger.info("[EPUB TOC] Calling LLM for chapter mapping...")
            response = client.models.generate_content(
                model="gemini-flash-lite-latest", contents=prompt
            )
            logger.info("[EPUB TOC] LLM response received")

            # Parse response
            response_text = response.text.strip()
            # Remove markdown code blocks if present
            if response_text.startswith("```"):
                response_text = response_text.split("```")[1]
                if response_text.startswith("json"):
                    response_text = response_text[4:]
            response_text = response_text.strip()

            mapping = json.loads(response_text)

            # Convert to our format: path -> (title, level)
            result = {}
            for path, info in mapping.items():
                if isinstance(info, dict) and "title" in info:
                    result[path] = (info["title"], info.get("level", 1))

            logger.info(f"LLM created mapping for {len(result)} paths")
            return result

        except Exception as e:
            logger.error(f"LLM chapter mapping failed: {e}")
            return {}

    def _fallback_path_matching(self, toc_entries: dict, xhtml_paths: set) -> dict:
        """Fallback: simple filename matching"""
        result = {}
        for path in xhtml_paths:
            normalized = path.split("/")[-1]
            for toc_path, info in toc_entries.items():
                toc_normalized = toc_path.split("/")[-1].split("#")[0]
                if normalized == toc_normalized:
                    result[path] = info
                    break
        return result

    def _parse_toc_items(self, items, result: dict, level: int):
        """Recursively parse TOC items (can be nested)"""
        from ebooklib import epub

        for item in items:
            if isinstance(item, epub.Link):
                # Simple link: has href and title
                href = item.href.split("#")[0]  # Remove fragment identifier
                title = item.title
                if href and title:  # Only add if both are valid
                    result[href] = (title, level)
                    logger.debug(f"TOC Link: {href} -> '{title}' (level {level})")
            elif isinstance(item, tuple):
                # Nested structure: (section/link, children)
                if len(item) >= 1:
                    section = item[0]
                    children = item[1] if len(item) > 1 else []

                    if isinstance(section, epub.Section):
                        # Section is just a grouping with title, no href
                        # The actual content links are in children
                        logger.debug(f"TOC Section: '{section.title}' (level {level})")
                        # Recurse into children at same level since Section is just a label
                        if children:
                            self._parse_toc_items(children, result, level)
                    elif isinstance(section, epub.Link):
                        # This is a Link that may have children
                        href = section.href.split("#")[0]
                        title = section.title
                        if href and title:
                            result[href] = (title, level)
                            logger.debug(
                                f"TOC Link (nested): {href} -> '{title}' (level {level})"
                            )
                        # Recurse into children at deeper level
                        if children:
                            self._parse_toc_items(children, result, level + 1)
            elif isinstance(item, epub.Section):
                # Direct Section without children tuple
                logger.debug(f"TOC Section (direct): '{item.title}' (level {level})")
                # No href to add, but if there's item content we should handle it

    def _detect_headers_from_html(
        self, sentences: List[SentenceMetadata], book
    ) -> List[Tuple[int, int, str]]:
        """Fallback: detect headers from HTML heading tags"""
        from ebooklib import ITEM_DOCUMENT
        from bs4 import BeautifulSoup

        headers = []
        sent_to_idx = {s.text.strip(): i for i, s in enumerate(sentences)}

        for item in book.get_items():
            if item.get_type() != ITEM_DOCUMENT:
                continue

            content = item.get_body_content().decode("utf-8", errors="ignore")
            soup = BeautifulSoup(content, "lxml")

            for level in range(1, 7):
                for heading in soup.find_all(f"h{level}"):
                    text = heading.get_text(strip=True)

                    if text in sent_to_idx:
                        headers.append((sent_to_idx[text], level, text))
                    else:
                        for sent_text, idx in sent_to_idx.items():
                            if text in sent_text or sent_text in text:
                                headers.append((idx, level, sent_text))
                                break

        headers.sort(key=lambda x: x[0])
        return headers


class LLMTOCGenerator:
    """Use Gemini LLM to detect chapter boundaries in headerless documents"""

    def __init__(self, window_size: int = 5000, sample_size: int = 500):
        self.window_size = window_size
        self.sample_size = sample_size
        logger.info("[LLM TOC] Creating GenAI client with timeout...")
        self.client = genai.Client(
            api_key=os.environ.get("GEMINI_API_KEY")
        )
        logger.info("[LLM TOC] GenAI client ready")

    def detect_chapters(
        self, sentences: List[SentenceMetadata]
    ) -> List[Tuple[int, int, str]]:
        """
        Use windowed LLM approach to detect chapter boundaries.
        Returns list of (sentence_index, hierarchy_level, chapter_title)
        """
        full_text = " ".join(s.text for s in sentences)
        text_length = len(full_text)

        logger.info(
            f"[LLM TOC] Starting with {len(sentences)} sentences, text length: {text_length} chars"
        )

        if text_length < self.window_size:
            # Document too short, treat as single chapter
            logger.info(
                "[LLM TOC] Text shorter than window_size, treating as single chapter"
            )
            return [(0, 1, "Chapter 1")]

        chapters = []
        current_pos = 0
        chapter_num = 1
        window_count = 0

        while current_pos < text_length:
            window_count += 1
            logger.info(
                f"[LLM TOC] Processing window {window_count} at position {current_pos}/{text_length}"
            )

            # Get window
            window_end = min(current_pos + self.window_size, text_length)
            window_text = full_text[current_pos:window_end]

            # Sample first N characters
            sample = window_text[: self.sample_size]

            logger.info(f"[LLM TOC] Calling LLM for sample: {sample[:100]}...")

            # Ask LLM
            is_new_chapter, title = self._analyze_sample(sample)

            logger.info(
                f"[LLM TOC] LLM response: is_new_chapter={is_new_chapter}, title={title}"
            )

            if is_new_chapter or current_pos == 0:
                # Find the sentence index for this position
                char_count = 0
                sent_idx = 0
                for i, sent in enumerate(sentences):
                    if char_count >= current_pos:
                        sent_idx = i
                        break
                    char_count += len(sent.text) + 1

                if not title:
                    title = f"Chapter {chapter_num}"

                chapters.append((sent_idx, 1, title))
                logger.info(
                    f"[LLM TOC] Added chapter {chapter_num}: {title} at sentence {sent_idx}"
                )
                chapter_num += 1

            current_pos = window_end

        logger.info(
            f"[LLM TOC] Completed. Found {len(chapters)} chapters in {window_count} windows"
        )
        return chapters

    def _analyze_sample(self, sample: str) -> Tuple[bool, Optional[str]]:
        """
        Ask LLM if this sample represents a new chapter.
        Returns (is_new_chapter, suggested_title)
        """
        prompt = f"""Analyze this text sample from a book. Determine if it appears to be the beginning of a new chapter or major section.

Text sample:
\"\"\"
{sample}
\"\"\"

Respond in this exact format:
IS_NEW_CHAPTER: yes or no
CHAPTER_TITLE: suggested title (only if IS_NEW_CHAPTER is yes)

Only say "yes" if there are clear signals like:
- A chapter number or title
- A significant scene change
- A new time/location indicator
- A dramatic shift in topic"""

        try:
            logger.info("[LLM TOC] Sending request to Gemini...")
            response = self.client.models.generate_content(
                model="gemini-flash-lite-latest", contents=prompt
            )
            logger.info("[LLM TOC] Received response from Gemini")

            text = response.text

            # Parse response
            is_new = "is_new_chapter: yes" in text.lower()

            title = None
            if is_new:
                title_match = re.search(r"chapter_title:\s*(.+)", text, re.IGNORECASE)
                if title_match:
                    title = title_match.group(1).strip()

            return is_new, title

        except Exception as e:
            logger.error(f"[LLM TOC] LLM analysis failed: {e}")
            return False, None


def generate_structure(
    sentences: List[SentenceMetadata], file_path: str, use_llm_fallback: bool = True
) -> DocumentSkeleton:
    """
    Generate document structure by detecting headers.

    Args:
        sentences: List of extracted sentences
        file_path: Path to source document
        use_llm_fallback: Whether to use LLM for headerless documents

    Returns:
        DocumentSkeleton with TOC and enriched sentences
    """
    logger.info(f"[STRUCTURE] Starting generate_structure for {file_path}")
    file_lower = file_path.lower()

    # Detect headers based on file type
    if file_lower.endswith(".pdf"):
        logger.info("[STRUCTURE] Using PDFStructureAnalyzer")
        analyzer = PDFStructureAnalyzer(file_path)
    elif file_lower.endswith(".epub"):
        logger.info("[STRUCTURE] Using EPUBStructureAnalyzer")
        analyzer = EPUBStructureAnalyzer(file_path)
    else:
        headers = []
        analyzer = None

    is_epub = file_lower.endswith(".epub")

    if analyzer:
        logger.info("[STRUCTURE] Running detect_headers...")
        headers = analyzer.detect_headers(sentences)
    else:
        headers = []

    # If no headers detected and LLM fallback enabled
    if not headers and use_llm_fallback:
        logger.info(
            "[STRUCTURE] No headers detected, using LLM fallback for TOC generation"
        )
        llm_gen = LLMTOCGenerator()
        headers = llm_gen.detect_chapters(sentences)

    # Build TOC
    # toc = [TOCEntry(title=h[2], level=h[1], sentence_index=h[0]) for h in headers]
    toc = []
    for idx, h in enumerate(headers):
        sent_idx = h[0]
        level = h[1]
        title = h[2]

        # Get location info from the starting sentence
        sent = sentences[sent_idx] if sent_idx < len(sentences) else None
        cfi = getattr(sent, "cfi", None) if sent else None
        page_num = getattr(sent, "page_number", None) if sent else None

        toc.append(
            TOCEntry(
                title=title,
                level=level,
                sentence_index=sent_idx,
                index=idx,
                cfi=cfi,
                page_number=page_num,
            )
        )

    logger.info(f"[STRUCTURE] Built TOC with {len(toc)} entries")

    # Enrich sentences with chapter info
    # For EPUBs, sentences are already enriched directly by xhtml_path in detect_headers
    # This index-based enrichment is only needed for PDFs and LLM fallback
    if toc and not is_epub:
        current_chapter = toc[0].title
        current_level = toc[0].level
        toc_idx = 0

        for i, sent in enumerate(sentences):
            # Check if we've reached a new chapter
            if toc_idx < len(toc) - 1 and i >= toc[toc_idx + 1].sentence_index:
                toc_idx += 1
                current_chapter = toc[toc_idx].title
                current_level = toc[toc_idx].level

            sent.chapter_name = current_chapter
            sent.hierarchy_level = current_level

    logger.info(
        f"[STRUCTURE] Completed. Returning skeleton with {len(toc)} TOC entries"
    )
    return DocumentSkeleton(toc=toc, total_sentences=len(sentences))


def generate_chapter_summaries(
    sentences: List[SentenceMetadata], toc: List[TOCEntry], cost_tracker=None
) -> List[ChapterSummary]:
    """
    Generate summaries for each chapter using LLM.

    Args:
        sentences: List of sentences with chapter_name populated
        toc: List of TOC entries
        cost_tracker: Optional CostTracker to record LLM costs

    Returns:
        List of ChapterSummary objects
    """
    import json

    if not sentences or not toc:
        logger.info("[SUMMARIES] No sentences or TOC, skipping summary generation")
        return []

    logger.info(
        f"[SUMMARIES] Starting summary generation for {len(sentences)} sentences"
    )

    # Create title -> index map
    toc_map = {t.title: t.index for t in toc}

    # Group sentences by chapter
    chapters = {}
    for i, sent in enumerate(sentences):
        chapter_name = getattr(sent, "chapter_name", None)
        if not chapter_name:
            continue

        if chapter_name not in chapters:
            chapters[chapter_name] = {
                "sentence_start": i,
                "sentence_end": i,
                "texts": [],
            }

        chapters[chapter_name]["sentence_end"] = i
        chapters[chapter_name]["texts"].append(sent.text)

    logger.info(f"[SUMMARIES] Found {len(chapters)} chapters to summarize")

    # Generate summary for each chapter
    summaries = []
    logger.info("[SUMMARIES] Creating GenAI client...")
    client = genai.Client(
        api_key=os.environ.get("GEMINI_API_KEY")
    )
    logger.info("[SUMMARIES] GenAI client ready")

    for chapter_name, data in chapters.items():
        logger.info(f"[SUMMARIES] Processing chapter: {chapter_name}")

        # Get index
        chapter_id = toc_map.get(chapter_name, 0)

        # Skip very short chapters (likely front/back matter)
        if len(data["texts"]) < 5:
            logger.debug(f"[SUMMARIES] Skipping short chapter: {chapter_name}")
            continue

        # Concatenate text (limit to ~6000 chars for context window)
        chapter_text = " ".join(data["texts"])
        if len(chapter_text) > 6000:
            chapter_text = chapter_text[:6000] + "..."

        try:
            logger.info(f"[SUMMARIES] Calling LLM for chapter {chapter_name}...")
            prompt = f"""Analyze this chapter from a book and provide:
1. A 2-3 sentence summary of what happens
2. Key characters mentioned (list of names)
3. Key events or plot points (list of 3-5 items)

Chapter: {chapter_name}

Text:
\"\"\"
{chapter_text}
\"\"\"

Respond in this exact JSON format:
{{"summary": "...", "key_characters": ["name1", "name2"], "key_events": ["event1", "event2"]}}"""

            response = client.models.generate_content(
                model="gemini-flash-lite-latest", contents=prompt
            )
            logger.info(f"[SUMMARIES] LLM response received for {chapter_name}")

            # Track cost if tracker provided
            if cost_tracker:
                cost_tracker.record_from_response("chapter_summaries", response)

            # Parse response
            response_text = response.text.strip()
            if response_text.startswith("```"):
                response_text = response_text.split("```")[1]
                if response_text.startswith("json"):
                    response_text = response_text[4:]
            response_text = response_text.strip()

            result = json.loads(response_text)

            summaries.append(
                ChapterSummary(
                    chapter_name=chapter_name,
                    sentence_start=data["sentence_start"],
                    sentence_end=data["sentence_end"],
                    summary=result.get("summary", ""),
                    key_characters=result.get("key_characters", []),
                    key_events=result.get("key_events", []),
                )
            )

            logger.info(f"Generated summary for: {chapter_name} (ID: {chapter_id})")

        except Exception as e:
            logger.error(
                f"[SUMMARIES] Failed to generate summary for {chapter_name}: {e}"
            )
            # Add placeholder summary
            summaries.append(
                ChapterSummary(
                    chapter_name=chapter_name,
                    sentence_start=data["sentence_start"],
                    sentence_end=data["sentence_end"],
                    summary=f"Chapter {chapter_name}",
                    key_characters=[],
                    key_events=[],
                )
            )

    # Sort by sentence_start to maintain chapter order
    summaries.sort(key=lambda x: x.sentence_start)

    logger.info(f"[SUMMARIES] Completed. Generated {len(summaries)} chapter summaries")
    return summaries
