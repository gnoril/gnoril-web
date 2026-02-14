"""Configuration for the index layer service."""
import os

class Config:
    # gRPC ports
    INDEXING_PORT = int(os.environ.get("INDEXING_PORT", "50052"))
    SEARCH_PORT = int(os.environ.get("SEARCH_PORT", "50053"))
    
    # Data paths
    DATA_PATH = os.environ.get("DATA_PATH", "/app/data")
    UPLOADS_PATH = os.environ.get("UPLOADS_PATH", "/app/uploads")
    
    # Vector index settings
    VECTOR_DIMENSION = int(os.environ.get("VECTOR_DIMENSION", "512"))
    
    # LMDB settings
    LMDB_MAP_SIZE = int(os.environ.get("LMDB_MAP_SIZE", str(100 * 1024 * 1024)))  # 100MB default
    
    # GCS settings (optional)
    GCS_BUCKET = os.environ.get("GCS_BUCKET_NAME") or os.environ.get("GCS_BUCKET", "")
    GCS_ENABLED = bool(GCS_BUCKET)
    
    @classmethod
    def get_index_path(cls):
        return os.path.join(cls.DATA_PATH, "index")
    
    @classmethod
    def get_lmdb_path(cls):
        return os.path.join(cls.DATA_PATH, "lmdb")
