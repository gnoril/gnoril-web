"""Vector index using USearch for HNSW similarity search."""
import os
import logging
from typing import Dict, List, Optional, Tuple
from threading import Lock

import numpy as np
from usearch.index import Index, MetricKind, ScalarKind

from config import Config

logger = logging.getLogger(__name__)


class VectorIndex:
    """Manages per-book USearch HNSW vector indices."""
    
    def __init__(self, base_path: str = None, dimension: int = None):
        self.base_path = base_path or Config.get_index_path()
        self.dimension = dimension or Config.VECTOR_DIMENSION
        self.indices: Dict[str, Index] = {}
        self.lock = Lock()
        
        os.makedirs(self.base_path, exist_ok=True)
        logger.info(f"VectorIndex initialized: path={self.base_path}, dim={self.dimension}")
    
    def _get_index_path(self, book_id: str) -> str:
        return os.path.join(self.base_path, f"{book_id}.usearch")
    
    def get_or_create_index(self, book_id: str) -> Index:
        """Get existing index or create a new one for the book."""
        with self.lock:
            if book_id in self.indices:
                return self.indices[book_id]
            
            # Create new index with cosine similarity
            index = Index(
                ndim=self.dimension,
                metric=MetricKind.Cos,
                dtype=ScalarKind.F32,
                connectivity=16,
                expansion_add=128,
                expansion_search=64,
            )
            
            self.indices[book_id] = index
            logger.info(f"Created new index for book: {book_id}")
            return index
    
    def add_vectors(
        self, 
        book_id: str, 
        embeddings: np.ndarray, 
        indices: List[int]
    ) -> bool:
        """Add vectors to the book's index."""
        if len(indices) == 0:
            return True
        
        try:
            index = self.get_or_create_index(book_id)
            
            # Ensure embeddings are float32
            if embeddings.dtype != np.float32:
                embeddings = embeddings.astype(np.float32)
            
            # Add vectors with their keys
            keys = np.array(indices, dtype=np.uint64)
            index.add(keys, embeddings)
            
            logger.info(f"Added {len(indices)} vectors to book {book_id}")
            return True
            
        except Exception as e:
            logger.error(f"Failed to add vectors: {e}")
            return False
    
    def search(
        self, 
        book_id: str, 
        query_vector: np.ndarray, 
        top_k: int = 5
    ) -> List[Tuple[int, float]]:
        """Search for similar vectors."""
        results = []
        
        with self.lock:
            if book_id not in self.indices:
                logger.warning(f"No index found for book: {book_id}")
                return results
            
            index = self.indices[book_id]
        
        try:
            # Ensure query is float32
            if query_vector.dtype != np.float32:
                query_vector = query_vector.astype(np.float32)
            
            # Search
            matches = index.search(query_vector, top_k)
            
            # Convert results - matches.keys are the vector IDs, matches.distances are similarities
            for key, distance in zip(matches.keys, matches.distances):
                results.append((int(key), float(distance)))
                
        except Exception as e:
            logger.error(f"Search failed: {e}")
        
        return results
    
    def has_book(self, book_id: str) -> bool:
        """Check if a book's index is loaded."""
        with self.lock:
            return book_id in self.indices
    
    def save(self, book_id: str) -> bool:
        """Save the book's index to disk."""
        with self.lock:
            if book_id not in self.indices:
                return False
            
            try:
                path = self._get_index_path(book_id)
                self.indices[book_id].save(path)
                logger.info(f"Saved index: {path}")
                return True
            except Exception as e:
                logger.error(f"Failed to save index: {e}")
                return False
    
    def load(self, book_id: str, path: str = None) -> bool:
        """Load a book's index from disk."""
        path = path or self._get_index_path(book_id)
        
        if not os.path.exists(path):
            return False
        
        with self.lock:
            try:
                index = Index.restore(path)
                self.indices[book_id] = index
                logger.info(f"Loaded index: {path}")
                return True
            except Exception as e:
                logger.error(f"Failed to load index: {e}")
                return False
    
    def remove_book(self, book_id: str) -> bool:
        """Remove a book's index."""
        with self.lock:
            if book_id in self.indices:
                del self.indices[book_id]
            
            # Remove persisted file
            path = self._get_index_path(book_id)
            if os.path.exists(path):
                os.remove(path)
            
            logger.info(f"Removed index for book: {book_id}")
            return True
    
    def get_vector_count(self, book_id: str) -> int:
        """Get the number of vectors in a book's index."""
        with self.lock:
            if book_id not in self.indices:
                return 0
            return len(self.indices[book_id])
