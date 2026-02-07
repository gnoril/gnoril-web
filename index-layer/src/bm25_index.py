"""BM25 index for text-based search with RRF fusion."""
import logging
import re
from typing import Dict, List, Tuple
from collections import defaultdict

from rank_bm25 import BM25Okapi

logger = logging.getLogger(__name__)


def tokenize(text: str) -> List[str]:
    """Simple tokenizer for BM25."""
    # Lowercase and split on non-alphanumeric
    text = text.lower()
    tokens = re.findall(r'\b\w+\b', text)
    return tokens


class BM25Index:
    """BM25 text search index."""
    
    def __init__(self):
        self.documents: Dict[int, str] = {}
        self.doc_ids: List[int] = []
        self.bm25: BM25Okapi = None
        self._dirty = False
    
    def add_document(self, doc_id: int, text: str):
        """Add a document to the index."""
        self.documents[doc_id] = text
        self._dirty = True
    
    def _rebuild_if_needed(self):
        """Rebuild BM25 index if documents changed."""
        if not self._dirty:
            return
        
        if not self.documents:
            self.bm25 = None
            self._dirty = False
            return
        
        # Sort by doc_id for consistent ordering
        self.doc_ids = sorted(self.documents.keys())
        corpus = [tokenize(self.documents[doc_id]) for doc_id in self.doc_ids]
        
        self.bm25 = BM25Okapi(corpus)
        self._dirty = False
        logger.info(f"Rebuilt BM25 index with {len(self.doc_ids)} documents")
    
    def search(self, query: str, top_k: int = 10) -> List[Tuple[int, float]]:
        """Search the index."""
        self._rebuild_if_needed()
        
        if self.bm25 is None or not self.doc_ids:
            return []
        
        query_tokens = tokenize(query)
        if not query_tokens:
            return []
        
        scores = self.bm25.get_scores(query_tokens)
        
        # Get top-k results
        results = []
        for i, score in enumerate(scores):
            if score > 0:
                results.append((self.doc_ids[i], float(score)))
        
        # Sort by score descending
        results.sort(key=lambda x: x[1], reverse=True)
        return results[:top_k]
    
    def size(self) -> int:
        """Get number of documents."""
        return len(self.documents)
    
    def empty(self) -> bool:
        """Check if index is empty."""
        return len(self.documents) == 0


class RRFFusion:
    """Reciprocal Rank Fusion for combining search results."""
    
    def __init__(self, k: int = 60):
        """
        Args:
            k: RRF constant (default 60 as per original paper)
        """
        self.k = k
    
    def fuse(
        self, 
        vector_results: List[Tuple[int, float]], 
        bm25_results: List[Tuple[int, float]], 
        top_k: int = 10
    ) -> List[Tuple[int, float]]:
        """
        Fuse vector and BM25 results using RRF.
        
        Args:
            vector_results: List of (doc_id, score) from vector search
            bm25_results: List of (doc_id, score) from BM25 search
            top_k: Number of results to return
            
        Returns:
            List of (doc_id, fused_score) sorted by score
        """
        scores = defaultdict(float)
        
        # Add vector scores
        for rank, (doc_id, _) in enumerate(vector_results, start=1):
            scores[doc_id] += 1.0 / (self.k + rank)
        
        # Add BM25 scores
        for rank, (doc_id, _) in enumerate(bm25_results, start=1):
            scores[doc_id] += 1.0 / (self.k + rank)
        
        # Sort by fused score
        results = [(doc_id, score) for doc_id, score in scores.items()]
        results.sort(key=lambda x: x[1], reverse=True)
        
        return results[:top_k]
