"""GraphSearchService implementation."""
import json
import logging
import os
from typing import Dict, Set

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


class GraphSearchServiceImpl(gnoril_pb2_grpc.GraphSearchServiceServicer):
    """gRPC service for searching indexed graphs."""
    
    def __init__(self, vector_index: VectorIndex):
        self.vector_index = vector_index
        self.lmdb_base_path = Config.get_lmdb_path()
        self.loaded_books: Set[str] = set()
        self.bm25_indices: Dict[str, BM25Index] = {}
    
    def _ensure_book_loaded(self, book_id: str, user_id: str = "") -> bool:
        """Ensure a book's index is loaded into memory."""
        if book_id in self.loaded_books:
            return True
        
        logger.info(f"Loading book {book_id} from storage...")
        
        # Check if already in memory
        if self.vector_index.has_book(book_id):
            self.loaded_books.add(book_id)
            return True
        
        # Try to load from disk
        data_dir = Config.DATA_PATH
        index_file = os.path.join(data_dir, "index", f"{book_id}.usearch")
        
        if not os.path.exists(index_file):
            # Try to download from GCS
            if Config.GCS_ENABLED and Config.GCS_BUCKET:
                logger.info(f"Index not found locally, attempting download from GCS bucket: {Config.GCS_BUCKET}")
                gcs_path = f"indexes/{book_id}.usearch"
                if download_file_from_gcs(Config.GCS_BUCKET, gcs_path, index_file):
                    logger.info("Successfully downloaded .usearch index")
                    
                    # Also download LMDB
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
        
        # Load vector index
        if not self.vector_index.load(book_id, index_file):
            logger.error(f"Failed to load vector index for {book_id}")
            return False
        
        # Build BM25 index from LMDB metadata
        try:
            metadata = MetadataStore(self.lmdb_base_path, book_id, readonly=True)
            bm25 = BM25Index()
            
            # Load all chunks and add to BM25
            nodes = metadata.list_nodes()
            for key in nodes:
                if key.startswith("chunk_"):
                    chunk_json = metadata.get(key)
                    if chunk_json:
                        try:
                            chunk = json.loads(chunk_json)
                            chunk_id = chunk.get("chunk_id", 0)
                            text = chunk.get("text", "")
                            if text:
                                bm25.add_document(chunk_id, text)
                        except json.JSONDecodeError:
                            pass
            
            metadata.close()
            
            if not bm25.empty():
                self.bm25_indices[book_id] = bm25
                logger.info(f"Built BM25 index with {bm25.size()} documents")
                
        except Exception as e:
            logger.warning(f"Failed to build BM25 index: {e}")
        
        self.loaded_books.add(book_id)
        logger.info(f"Book {book_id} loaded successfully")
        return True
    
    def SearchGraph(
        self, 
        request: gnoril_pb2.SearchGraphRequest, 
        context: grpc.ServicerContext
    ) -> gnoril_pb2.SearchGraphResponse:
        """Search the indexed graph."""
        
        book_id = request.book_id
        user_id = request.user_id
        top_k = request.top_k if request.top_k > 0 else 5
        
        query_vector = np.array(list(request.query_vector), dtype=np.float32)
        
        response = gnoril_pb2.SearchGraphResponse()
        
        if query_vector.size == 0:
            logger.warning("Empty query vector")
            return response
        
        logger.info(f"SearchGraph: book_id={book_id}, top_k={top_k}, dim={query_vector.size}")
        
        if not user_id:
            context.set_code(grpc.StatusCode.INVALID_ARGUMENT)
            context.set_details("user_id required")
            return response
        
        if not self._ensure_book_loaded(book_id, user_id):
            context.set_code(grpc.StatusCode.NOT_FOUND)
            context.set_details("Book index not available")
            return response
        
        # 1. Vector search
        vector_matches = self.vector_index.search(book_id, query_vector, top_k * 2)
        
        # Convert to (chunk_id, score) - USearch returns distance, convert to similarity
        vector_results = [(int(idx), 1.0 - dist) for idx, dist in vector_matches]
        
        # 2. Hybrid search with BM25 if available
        final_results = vector_results
        
        if book_id in self.bm25_indices and not self.bm25_indices[book_id].empty():
            # Get text from top vector result for BM25 query
            metadata = MetadataStore(self.lmdb_base_path, book_id, readonly=True)
            
            bm25_query = ""
            if vector_results:
                key = f"chunk_{vector_results[0][0]}"
                chunk_json = metadata.get(key)
                if chunk_json:
                    try:
                        chunk = json.loads(chunk_json)
                        bm25_query = chunk.get("text", "")[:200]
                    except json.JSONDecodeError:
                        pass
            
            if bm25_query:
                bm25_results = self.bm25_indices[book_id].search(bm25_query, top_k * 2)
                
                # RRF Fusion
                rrf = RRFFusion()
                final_results = rrf.fuse(vector_results, bm25_results, top_k)
                logger.info(f"Hybrid search: vec={len(vector_results)}, bm25={len(bm25_results)}, fused={len(final_results)}")
            
            metadata.close()
        
        # Limit to top_k
        if len(final_results) > top_k:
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
            node_result.score = score
            node_result.metadata_json = chunk_json
        
        metadata.close()
        
        logger.info(f"SearchGraph: {len(response.nodes)} chunks returned")
        return response
    
    def GetBookTOC(
        self, 
        request: gnoril_pb2.GetBookTOCRequest, 
        context: grpc.ServicerContext
    ) -> gnoril_pb2.GetBookTOCResponse:
        """Get the table of contents for a book."""
        
        book_id = request.id
        logger.info(f"GetBookTOC: book_id={book_id}")
        
        response = gnoril_pb2.GetBookTOCResponse()
        
        try:
            metadata = MetadataStore(self.lmdb_base_path, book_id, readonly=True)
            toc_json = metadata.get("book:toc")
            metadata.close()
            
            response.toc_json = toc_json
            
        except Exception as e:
            logger.error(f"Failed to retrieve TOC: {e}")
            context.set_code(grpc.StatusCode.INTERNAL)
            context.set_details(f"Failed to retrieve TOC: {e}")
        
        return response
    
    def GetChapterSummaries(
        self, 
        request: gnoril_pb2.GetChapterSummariesRequest, 
        context: grpc.ServicerContext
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
                    
                    # Handle "name" vs "chapter_name"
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
