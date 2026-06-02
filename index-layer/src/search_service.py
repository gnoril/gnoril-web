"""GraphSearchService implementation."""
import json
import logging
import os
import re
from typing import Dict, List, Optional, Set, Tuple

import grpc
import numpy as np

from config import Config
from vector_index import VectorIndex
from metadata_store import MetadataStore
from bm25_index import BM25Index, RRFFusion
from gcs import download_file_from_gcs, download_dir_from_gcs

# Import generated proto
import sys
sys.path.insert(0, os.path.join(os.path.dirname(__file__), 'generated'))
from generated import gnoril_pb2
from generated import gnoril_pb2_grpc

logger = logging.getLogger(__name__)


def _normalize_chapter(name: Optional[str]) -> str:
    if not name:
        return ""
    return re.sub(r"\s+", " ", name.replace("\xa0", " ")).strip().lower()


def _extract_cfi_spine(cfi: str) -> Optional[str]:
    if not cfi:
        return None
    m = re.search(r"epubcfi\((/[^!]+!)", cfi)
    return m.group(1) if m else None


class GraphSearchServiceImpl(gnoril_pb2_grpc.GraphSearchServiceServicer):
    """gRPC service for searching indexed graphs."""

    def __init__(self, vector_index: VectorIndex):
        self.vector_index = vector_index
        self.lmdb_base_path = Config.get_lmdb_path()
        self.loaded_books: Set[str] = set()
        self.bm25_indices: Dict[str, BM25Index] = {}
        # Per-book in-memory chunk metadata index for fast chapter/range/CFI lookups:
        # { book_id: { "total_chunks": int, "chapter_map": {name: [ids]}, "chunk_chapter": {id: name}, "chunk_cfis": [(id, cfi)] } }
        self.book_chunk_index: Dict[str, dict] = {}

    def _build_metadata_cache(self, book_id: str) -> dict:
        """Scan LMDB once for a book to build BM25 index + chapter/CFI maps."""
        if book_id in self.book_chunk_index and book_id in self.bm25_indices:
            return self.book_chunk_index[book_id]

        chapter_map: Dict[str, List[int]] = {}
        chunk_chapter: Dict[int, Optional[str]] = {}
        chunk_cfis: List[Tuple[int, str]] = []
        max_chunk_id = -1
        bm25 = BM25Index()

        try:
            metadata = MetadataStore(self.lmdb_base_path, book_id, readonly=True)
            nodes = metadata.list_nodes()
            for key in nodes:
                if not key.startswith("chunk_"):
                    continue
                chunk_json = metadata.get(key)
                if not chunk_json:
                    continue
                try:
                    chunk = json.loads(chunk_json)
                    chunk_id = int(chunk.get("chunk_id", 0))
                    if chunk_id > max_chunk_id:
                        max_chunk_id = chunk_id

                    text = chunk.get("text", "")
                    if text:
                        bm25.add_document(chunk_id, text)

                    ch_name = chunk.get("chapter_name")
                    chunk_chapter[chunk_id] = ch_name
                    if ch_name:
                        chapter_map.setdefault(ch_name, []).append(chunk_id)

                    coords = chunk.get("coordinates") or {}
                    cfi_start = coords.get("epub_cfi_start")
                    if cfi_start:
                        chunk_cfis.append((chunk_id, cfi_start))
                except (json.JSONDecodeError, ValueError):
                    pass
            metadata.close()
        except Exception as e:
            logger.warning(f"Failed to build metadata cache for {book_id}: {e}")

        for ch_name in chapter_map:
            chapter_map[ch_name].sort()
        chunk_cfis.sort(key=lambda x: x[0])

        if not bm25.empty():
            self.bm25_indices[book_id] = bm25
            logger.info(f"Built BM25 index for {book_id} with {bm25.size()} documents")

        cache = {
            "total_chunks": max_chunk_id + 1 if max_chunk_id >= 0 else 0,
            "chapter_map": chapter_map,
            "chunk_chapter": chunk_chapter,
            "chunk_cfis": chunk_cfis,
        }
        self.book_chunk_index[book_id] = cache
        return cache

    def _ensure_book_loaded(self, book_id: str, user_id: str = "") -> bool:
        """Ensure a book's index and metadata cache are loaded into memory."""
        if book_id in self.loaded_books:
            if book_id not in self.book_chunk_index:
                self._build_metadata_cache(book_id)
            return True

        logger.info(f"Loading book {book_id} from storage...")

        # Check if vector index is already in memory
        if self.vector_index.has_book(book_id):
            self._build_metadata_cache(book_id)
            self.loaded_books.add(book_id)
            return True

        # Try to load from disk
        data_dir = Config.DATA_PATH
        index_file = os.path.join(data_dir, "index", f"{book_id}.usearch")

        if not os.path.exists(index_file):
            if Config.GCS_ENABLED and Config.GCS_BUCKET:
                logger.info(f"Index not found locally, attempting download from GCS bucket: {Config.GCS_BUCKET}")
                gcs_path = f"indexes/{book_id}.usearch"
                if download_file_from_gcs(Config.GCS_BUCKET, gcs_path, index_file):
                    logger.info("Successfully downloaded .usearch index")
                    lmdb_path = os.path.join(self.lmdb_base_path, book_id)
                    gcs_lmdb_prefix = f"indexes/{book_id}_lmdb"
                    if download_dir_from_gcs(Config.GCS_BUCKET, gcs_lmdb_prefix, lmdb_path):
                        logger.info("Successfully downloaded LMDB metadata")
                    else:
                        logger.warning("Failed to download LMDB metadata (might be missing)")
                else:
                    logger.error(f"Index not found in GCS: {gcs_path}")
                    return False
            else:
                logger.error(f"Index not found: {index_file}")
                return False

        if not self.vector_index.load(book_id, index_file):
            logger.error(f"Failed to load vector index for {book_id}")
            return False

        self._build_metadata_cache(book_id)
        self.loaded_books.add(book_id)
        logger.info(f"Book {book_id} loaded successfully")
        return True

    def _match_chapter_name(self, chapter_map: Dict[str, List[int]], query: str) -> Optional[str]:
        """Match a requested chapter name (exact, then substring, then token overlap)."""
        if not query or not chapter_map:
            return None
        q_norm = _normalize_chapter(query)
        # 1. Exact normalized match
        for name in chapter_map:
            if _normalize_chapter(name) == q_norm:
                return name
        # 2. Substring match
        for name in chapter_map:
            n_norm = _normalize_chapter(name)
            if q_norm in n_norm or n_norm in q_norm:
                return name
        # 3. Word overlap fallback
        q_words = set(re.findall(r"\w+", q_norm))
        if q_words:
            best_name = None
            best_score = 0
            for name in chapter_map:
                n_words = set(re.findall(r"\w+", _normalize_chapter(name)))
                overlap = len(q_words & n_words)
                if overlap > best_score:
                    best_score = overlap
                    best_name = name
            if best_score > 0:
                return best_name
        return None

    def _passes_filters(
        self,
        chunk_id: int,
        cache: dict,
        matched_chapter: Optional[str],
        max_chunk_id: int,
    ) -> bool:
        if max_chunk_id > 0 and chunk_id > max_chunk_id:
            return False
        if matched_chapter:
            if cache["chunk_chapter"].get(chunk_id) != matched_chapter:
                return False
        return True

    def SearchGraph(
        self,
        request: gnoril_pb2.SearchGraphRequest,
        context: grpc.ServicerContext,
    ) -> gnoril_pb2.SearchGraphResponse:
        """Search the indexed graph with optional chapter & spoiler filters."""
        book_id = request.book_id
        user_id = request.user_id
        top_k = request.top_k if request.top_k > 0 else 5
        chapter_filter = (request.chapter_name or "").strip()
        max_chunk_id = request.max_chunk_id if request.max_chunk_id > 0 else 0
        query_text = (request.query_text or "").strip()

        query_vector = np.array(list(request.query_vector), dtype=np.float32)
        response = gnoril_pb2.SearchGraphResponse()

        if query_vector.size == 0:
            logger.warning("Empty query vector")
            return response

        logger.info(
            f"SearchGraph: book_id={book_id}, top_k={top_k}, dim={query_vector.size}, "
            f"chapter={chapter_filter!r}, max_chunk_id={max_chunk_id}"
        )

        if not user_id:
            context.set_code(grpc.StatusCode.INVALID_ARGUMENT)
            context.set_details("user_id required")
            return response

        if not self._ensure_book_loaded(book_id, user_id):
            context.set_code(grpc.StatusCode.NOT_FOUND)
            context.set_details("Book index not available")
            return response

        cache = self.book_chunk_index.get(book_id, {})
        matched_chapter = (
            self._match_chapter_name(cache.get("chapter_map", {}), chapter_filter)
            if chapter_filter
            else None
        )
        has_filters = bool(matched_chapter or max_chunk_id > 0)
        fetch_k = min(max(top_k * 12, 100), max(cache.get("total_chunks", top_k * 2), top_k * 2)) if has_filters else top_k * 2

        # 1. Vector search
        vector_matches = self.vector_index.search(book_id, query_vector, fetch_k)
        vector_results = [(int(idx), 1.0 - dist) for idx, dist in vector_matches]
        if has_filters:
            vector_results = [
                (cid, sc) for cid, sc in vector_results
                if self._passes_filters(cid, cache, matched_chapter, max_chunk_id)
            ]

        # 2. Hybrid search with BM25 (prefer raw query_text over top hit text)
        final_results = vector_results
        if book_id in self.bm25_indices and not self.bm25_indices[book_id].empty():
            bm25_query = query_text
            if not bm25_query and vector_results:
                metadata = MetadataStore(self.lmdb_base_path, book_id, readonly=True)
                chunk_json = metadata.get(f"chunk_{vector_results[0][0]}")
                metadata.close()
                if chunk_json:
                    try:
                        bm25_query = json.loads(chunk_json).get("text", "")[:200]
                    except json.JSONDecodeError:
                        pass

            if bm25_query:
                bm25_results = self.bm25_indices[book_id].search(bm25_query, fetch_k)
                if has_filters:
                    bm25_results = [
                        (cid, sc) for cid, sc in bm25_results
                        if self._passes_filters(cid, cache, matched_chapter, max_chunk_id)
                    ]
                if vector_results and bm25_results:
                    rrf = RRFFusion()
                    final_results = rrf.fuse(vector_results, bm25_results, top_k)
                elif bm25_results:
                    final_results = bm25_results[:top_k]

        final_results = final_results[:top_k]

        # 3. Get chunk metadata from LMDB
        metadata = MetadataStore(self.lmdb_base_path, book_id, readonly=True)
        for chunk_idx, score in final_results:
            key = f"chunk_{chunk_idx}"
            chunk_json = metadata.get(key)
            if not chunk_json:
                continue
            node_result = response.nodes.add()
            node_result.id = key
            node_result.score = float(score)
            node_result.metadata_json = chunk_json
        metadata.close()

        logger.info(f"SearchGraph: {len(response.nodes)} chunks returned")
        return response

    def GetChunksByRange(
        self,
        request: gnoril_pb2.GetChunksByRangeRequest,
        context: grpc.ServicerContext,
    ) -> gnoril_pb2.GetChunksResponse:
        """Retrieve sequential chunks by chunk_id range [start_chunk_id, end_chunk_id]."""
        book_id = request.book_id
        user_id = request.user_id
        response = gnoril_pb2.GetChunksResponse()

        if not self._ensure_book_loaded(book_id, user_id):
            context.set_code(grpc.StatusCode.NOT_FOUND)
            context.set_details("Book index not available")
            return response

        cache = self.book_chunk_index.get(book_id, {})
        total = cache.get("total_chunks", 0)
        response.total_book_chunks = total
        if total == 0:
            return response

        start_id = max(0, request.start_chunk_id)
        end_id = min(total - 1, request.end_chunk_id)
        if end_id < start_id:
            end_id = start_id
        # Cap to 20 chunks per call to protect LLM context window
        if end_id - start_id + 1 > 20:
            end_id = start_id + 19

        logger.info(f"GetChunksByRange: book_id={book_id}, range={start_id}..{end_id} (total={total})")

        metadata = MetadataStore(self.lmdb_base_path, book_id, readonly=True)
        for cid in range(start_id, end_id + 1):
            key = f"chunk_{cid}"
            chunk_json = metadata.get(key)
            if not chunk_json:
                continue
            node = response.nodes.add()
            node.id = key
            node.score = 1.0
            node.metadata_json = chunk_json
        metadata.close()
        return response

    def GetChapterChunks(
        self,
        request: gnoril_pb2.GetChapterChunksRequest,
        context: grpc.ServicerContext,
    ) -> gnoril_pb2.GetChapterChunksResponse:
        """Retrieve sequential chunks belonging to a chapter (paginated)."""
        book_id = request.book_id
        user_id = request.user_id
        chapter_query = (request.chapter_name or "").strip()
        offset = max(0, request.offset)
        limit = request.limit if request.limit > 0 else 8
        limit = min(limit, 20)

        response = gnoril_pb2.GetChapterChunksResponse()

        if not self._ensure_book_loaded(book_id, user_id):
            context.set_code(grpc.StatusCode.NOT_FOUND)
            context.set_details("Book index not available")
            return response

        cache = self.book_chunk_index.get(book_id, {})
        chapter_map = cache.get("chapter_map", {})
        matched = self._match_chapter_name(chapter_map, chapter_query)

        if not matched:
            logger.info(f"GetChapterChunks: no match for {chapter_query!r} in {list(chapter_map.keys())}")
            return response

        chunk_ids = chapter_map[matched]
        response.matched_chapter_name = matched
        response.total_chunks = len(chunk_ids)
        response.start_chunk_id = chunk_ids[0]
        response.end_chunk_id = chunk_ids[-1]

        sliced = chunk_ids[offset : offset + limit]
        logger.info(
            f"GetChapterChunks: book_id={book_id}, chapter={matched!r}, "
            f"returning {len(sliced)}/{len(chunk_ids)} (offset={offset})"
        )

        metadata = MetadataStore(self.lmdb_base_path, book_id, readonly=True)
        for cid in sliced:
            key = f"chunk_{cid}"
            chunk_json = metadata.get(key)
            if not chunk_json:
                continue
            node = response.nodes.add()
            node.id = key
            node.score = 1.0
            node.metadata_json = chunk_json
        metadata.close()
        return response

    def SearchExactText(
        self,
        request: gnoril_pb2.SearchExactTextRequest,
        context: grpc.ServicerContext,
    ) -> gnoril_pb2.SearchGraphResponse:
        """Exact substring + BM25 keyword search across chunks."""
        book_id = request.book_id
        user_id = request.user_id
        query_text = (request.query_text or "").strip()
        top_k = request.top_k if request.top_k > 0 else 5
        top_k = min(top_k, 15)
        chapter_filter = (request.chapter_name or "").strip()
        max_chunk_id = request.max_chunk_id if request.max_chunk_id > 0 else 0

        response = gnoril_pb2.SearchGraphResponse()
        if not query_text:
            return response

        if not self._ensure_book_loaded(book_id, user_id):
            context.set_code(grpc.StatusCode.NOT_FOUND)
            context.set_details("Book index not available")
            return response

        cache = self.book_chunk_index.get(book_id, {})
        matched_chapter = (
            self._match_chapter_name(cache.get("chapter_map", {}), chapter_filter)
            if chapter_filter
            else None
        )

        # 1. Direct case-insensitive substring scan (fast over LMDB)
        q_lower = query_text.lower()
        exact_hits: List[Tuple[int, float]] = []
        metadata = MetadataStore(self.lmdb_base_path, book_id, readonly=True)
        total = cache.get("total_chunks", 0)
        for cid in range(total):
            if not self._passes_filters(cid, cache, matched_chapter, max_chunk_id):
                continue
            chunk_json = metadata.get(f"chunk_{cid}")
            if not chunk_json:
                continue
            try:
                text = json.loads(chunk_json).get("text", "")
            except json.JSONDecodeError:
                continue
            count = text.lower().count(q_lower)
            if count > 0:
                exact_hits.append((cid, 10.0 + float(count)))

        exact_hits.sort(key=lambda x: x[1], reverse=True)
        seen = {cid for cid, _ in exact_hits[:top_k]}
        combined = exact_hits[:top_k]

        # 2. Fill remaining slots with BM25 keyword matches
        if len(combined) < top_k and book_id in self.bm25_indices and not self.bm25_indices[book_id].empty():
            bm25_hits = self.bm25_indices[book_id].search(query_text, top_k * 5)
            for cid, score in bm25_hits:
                if cid in seen:
                    continue
                if not self._passes_filters(cid, cache, matched_chapter, max_chunk_id):
                    continue
                combined.append((cid, float(score)))
                seen.add(cid)
                if len(combined) >= top_k:
                    break

        for cid, score in combined[:top_k]:
            key = f"chunk_{cid}"
            chunk_json = metadata.get(key)
            if not chunk_json:
                continue
            node = response.nodes.add()
            node.id = key
            node.score = float(score)
            node.metadata_json = chunk_json
        metadata.close()

        logger.info(f"SearchExactText: book_id={book_id}, query={query_text!r}, returned={len(response.nodes)}")
        return response

    def GetPassageByProgress(
        self,
        request: gnoril_pb2.GetPassageByProgressRequest,
        context: grpc.ServicerContext,
    ) -> gnoril_pb2.GetChunksResponse:
        """Locate chunk(s) around the user's current reading position (CFI or progress %)."""
        book_id = request.book_id
        user_id = request.user_id
        current_cfi = (request.current_cfi or "").strip()
        progress_percent = request.progress_percent
        window = request.window if request.window > 0 else 3
        window = min(window, 10)

        response = gnoril_pb2.GetChunksResponse()
        if not self._ensure_book_loaded(book_id, user_id):
            context.set_code(grpc.StatusCode.NOT_FOUND)
            context.set_details("Book index not available")
            return response

        cache = self.book_chunk_index.get(book_id, {})
        total = cache.get("total_chunks", 0)
        response.total_book_chunks = total
        if total == 0:
            return response

        matched_cid = None

        # 1. Try matching by EPUB CFI spine + lexicographic CFI proximity
        if current_cfi:
            target_spine = _extract_cfi_spine(current_cfi)
            chunk_cfis = cache.get("chunk_cfis", [])
            if target_spine and chunk_cfis:
                same_spine = [(cid, cfi) for cid, cfi in chunk_cfis if _extract_cfi_spine(cfi) == target_spine]
                if same_spine:
                    # Pick the last chunk whose CFI <= current_cfi (or first in spine)
                    matched_cid = same_spine[0][0]
                    for cid, cfi in same_spine:
                        if cfi <= current_cfi:
                            matched_cid = cid
                        else:
                            break

        # 2. Fallback to progress_percent
        if matched_cid is None:
            pct = max(0, min(100, progress_percent))
            matched_cid = int(round((pct / 100.0) * (total - 1)))

        response.matched_chunk_id = matched_cid
        start_id = max(0, matched_cid - window)
        end_id = min(total - 1, matched_cid + window)

        logger.info(
            f"GetPassageByProgress: book_id={book_id}, cfi={current_cfi!r}, pct={progress_percent} -> "
            f"matched={matched_cid}, returning {start_id}..{end_id}"
        )

        metadata = MetadataStore(self.lmdb_base_path, book_id, readonly=True)
        for cid in range(start_id, end_id + 1):
            key = f"chunk_{cid}"
            chunk_json = metadata.get(key)
            if not chunk_json:
                continue
            node = response.nodes.add()
            node.id = key
            node.score = 1.0 if cid == matched_cid else 0.9
            node.metadata_json = chunk_json
        metadata.close()
        return response

    def GetBookTOC(
        self,
        request: gnoril_pb2.GetBookTOCRequest,
        context: grpc.ServicerContext,
    ) -> gnoril_pb2.GetBookTOCResponse:
        """Get the table of contents for a book, enriched with chunk ranges."""
        book_id = request.id
        logger.info(f"GetBookTOC: book_id={book_id}")
        response = gnoril_pb2.GetBookTOCResponse()

        try:
            metadata = MetadataStore(self.lmdb_base_path, book_id, readonly=True)
            toc_json = metadata.get("book:toc")
            metadata.close()

            if toc_json:
                # Enrich TOC entries with chunk_start, chunk_end, chunk_count
                try:
                    cache = self._build_metadata_cache(book_id)
                    chapter_map = cache.get("chapter_map", {})
                    toc_items = json.loads(toc_json)
                    for item in toc_items:
                        title = item.get("title", "")
                        matched = self._match_chapter_name(chapter_map, title)
                        if matched and chapter_map.get(matched):
                            cids = chapter_map[matched]
                            item["chunk_start"] = cids[0]
                            item["chunk_end"] = cids[-1]
                            item["chunk_count"] = len(cids)
                    toc_json = json.dumps(toc_items)
                except Exception as enrich_err:
                    logger.warning(f"Failed to enrich TOC with chunk ranges: {enrich_err}")

            response.toc_json = toc_json or ""
        except Exception as e:
            logger.error(f"Failed to retrieve TOC: {e}")
            context.set_code(grpc.StatusCode.INTERNAL)
            context.set_details(f"Failed to retrieve TOC: {e}")

        return response

    def GetChapterSummaries(
        self,
        request: gnoril_pb2.GetChapterSummariesRequest,
        context: grpc.ServicerContext,
    ) -> gnoril_pb2.GetChapterSummariesResponse:
        """Get chapter summaries for a book."""
        book_id = request.book_id
        logger.info(f"GetChapterSummaries: book_id={book_id}")
        response = gnoril_pb2.GetChapterSummariesResponse()

        try:
            metadata = MetadataStore(self.lmdb_base_path, book_id, readonly=True)
            summaries_json = metadata.get("book:summaries")
            metadata.close()

            if summaries_json:
                summaries = json.loads(summaries_json)
                for item in summaries:
                    summary = response.summaries.add()
                    if "name" in item:
                        summary.chapter_name = item["name"]
                    else:
                        summary.chapter_name = item.get("chapter_name", "")
                    if "sentence_start" in item:
                        summary.sentence_start = item["sentence_start"]
                    if "sentence_end" in item:
                        summary.sentence_end = item["sentence_end"]
                    summary.summary_text = item.get("summary", "")
                    if "id" in item:
                        summary.id = item["id"]
                    for char in item.get("key_characters", []):
                        summary.key_characters.append(char)
                    for event in item.get("key_events", []):
                        summary.key_events.append(event)
        except Exception as e:
            logger.error(f"Failed to retrieve summaries: {e}")
            context.set_code(grpc.StatusCode.INTERNAL)
            context.set_details(f"Failed to retrieve summaries: {e}")

        return response
