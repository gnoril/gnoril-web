"""Metadata store using LMDB for per-book key-value storage."""
import os
import logging
from typing import List, Optional

import lmdb

from config import Config

logger = logging.getLogger(__name__)


class MetadataStore:
    """Per-book LMDB key-value store for chunk metadata."""
    
    def __init__(
        self, 
        base_path: str = None, 
        book_id: str = None,
        map_size: int = None,
        readonly: bool = False
    ):
        self.base_path = base_path or Config.get_lmdb_path()
        self.book_id = book_id
        self.readonly = readonly
        self.map_size = map_size or Config.LMDB_MAP_SIZE
        
        # Per-book database path
        self.db_path = os.path.join(self.base_path, book_id) if book_id else self.base_path
        
        if not readonly:
            os.makedirs(self.db_path, exist_ok=True)
        
        # Open LMDB environment
        self.env = lmdb.open(
            self.db_path,
            map_size=self.map_size,
            readonly=readonly,
            create=not readonly,
            # Performance settings matching C++ version
            writemap=not readonly,
            sync=False,  # MDB_NOSYNC equivalent
            metasync=False,
        )
        
        logger.info(f"LMDB opened for book {book_id}: {self.db_path}")
    
    def close(self):
        """Close the LMDB environment."""
        if self.env:
            self.env.close()
            self.env = None
    
    def __enter__(self):
        return self
    
    def __exit__(self, exc_type, exc_val, exc_tb):
        self.close()
    
    def put(self, key: str, value: str) -> bool:
        """Store a key-value pair."""
        try:
            with self.env.begin(write=True) as txn:
                txn.put(key.encode('utf-8'), value.encode('utf-8'))
            return True
        except Exception as e:
            logger.error(f"put failed: {e}")
            return False
    
    def get(self, key: str) -> str:
        """Retrieve a value by key."""
        try:
            with self.env.begin(write=False) as txn:
                value = txn.get(key.encode('utf-8'))
                if value is None:
                    return ""
                return value.decode('utf-8')
        except Exception as e:
            logger.error(f"get failed: {e}")
            return ""
    
    def put_edges(self, node_id: str, edges_json: str) -> bool:
        """Store edges for a node."""
        key = f"edges:{node_id}"
        return self.put(key, edges_json)
    
    def get_edges(self, node_id: str) -> str:
        """Get edges for a node."""
        key = f"edges:{node_id}"
        return self.get(key)
    
    def delete(self, key: str) -> bool:
        """Delete a key."""
        try:
            with self.env.begin(write=True) as txn:
                txn.delete(key.encode('utf-8'))
            return True
        except Exception as e:
            logger.error(f"delete failed: {e}")
            return False
    
    def list_nodes(self) -> List[str]:
        """List all keys (excluding edge keys)."""
        nodes = []
        try:
            with self.env.begin(write=False) as txn:
                cursor = txn.cursor()
                for key, _ in cursor:
                    key_str = key.decode('utf-8')
                    # Skip edge keys
                    if not key_str.startswith("edges:"):
                        nodes.append(key_str)
        except Exception as e:
            logger.error(f"list_nodes failed: {e}")
        return nodes
    
    def sync(self):
        """Force sync to disk."""
        if self.env:
            self.env.sync()
