"""GraphIndexingService implementation."""
import json
import logging
import os
from typing import Optional

import grpc
import numpy as np

from config import Config
from vector_index import VectorIndex
from metadata_store import MetadataStore
from npy_loader import load_npy
from gcs import download_if_gcs, upload_file_to_gcs, upload_dir_to_gcs

# Import generated proto
import sys
sys.path.insert(0, os.path.join(os.path.dirname(__file__), 'generated'))
from generated import gnoril_pb2
from generated import gnoril_pb2_grpc

logger = logging.getLogger(__name__)


class GraphIndexingServiceImpl(gnoril_pb2_grpc.GraphIndexingServiceServicer):
    """gRPC service for indexing graph data."""
    
    def __init__(self, vector_index: VectorIndex):
        self.vector_index = vector_index
        self.lmdb_base_path = Config.get_lmdb_path()
    
    def IndexGraph(
        self, 
        request: gnoril_pb2.IndexGraphRequest, 
        context: grpc.ServicerContext
    ) -> gnoril_pb2.IndexGraphResponse:
        """Index a graph from chunks and embeddings files."""
        
        book_id = request.book_id
        user_id = request.user_id
        chunks_path = request.graph_path
        embeddings_path = request.embeddings_path
        num_chunks = request.total_nodes
        
        logger.info(f"IndexGraph: book_id={book_id}, num_chunks={num_chunks}")
        logger.info(f"  chunks_path: {chunks_path}")
        logger.info(f"  embeddings_path: {embeddings_path}")
        
        response = gnoril_pb2.IndexGraphResponse()
        
        # Initialize paths to None for cleanup safety
        local_chunks_path = None
        local_embeddings_path = None

        try:
            # Handle GCS paths
            local_chunks_path = download_if_gcs(chunks_path)
            local_embeddings_path = download_if_gcs(embeddings_path)

            # 1. Load chunks JSON
            with open(local_chunks_path, 'r') as f:
                chunks_data = json.load(f)
            
            # 2. Load embeddings NPY
            npy_data = load_npy(local_embeddings_path)
            if npy_data is None:
                response.success = False
                response.error_message = "Failed to load embeddings file"
                return response
            
            chunks = chunks_data.get("chunks", [])
            logger.info(f"Loaded {len(chunks)} chunks, {npy_data.num_vectors} embeddings (dim={npy_data.dimension})")
            
            # 3. Create per-book metadata store and store chunks
            metadata = MetadataStore(self.lmdb_base_path, book_id)
            chunks_stored = 0
            
            for chunk in chunks:
                chunk_id = chunk.get("chunk_id", 0)
                key = f"chunk_{chunk_id}"
                if metadata.put(key, json.dumps(chunk)):
                    chunks_stored += 1
            
            logger.info(f"Stored {chunks_stored} chunk metadata entries in LMDB")
            
            # 4. Store TOC and Summaries
            if "toc" in chunks_data:
                metadata.put("book:toc", json.dumps(chunks_data["toc"]))
                logger.info("Stored TOC in LMDB")
            
            # Handle both old and new field names
            if "chapter_details" in chunks_data:
                metadata.put("book:summaries", json.dumps(chunks_data["chapter_details"]))
                logger.info("Stored Chapter Summaries (chapter_details) in LMDB")
            elif "summaries" in chunks_data:
                metadata.put("book:summaries", json.dumps(chunks_data["summaries"]))
                logger.info("Stored Chapter Summaries (legacy) in LMDB")
            
            if "book_meta" in chunks_data:
                metadata.put("book:meta", json.dumps(chunks_data["book_meta"]))
                logger.info("Stored Book Meta in LMDB")
            
            # 5. Build vector index
            if npy_data.num_vectors > 0:
                indices = list(range(npy_data.num_vectors))
                if not self.vector_index.add_vectors(book_id, npy_data.data, indices):
                    response.success = False
                    response.error_message = "Failed to add vectors to index"
                    metadata.close()
                    return response
                
                self.vector_index.save(book_id)
            
            # Sync and close LMDB
            metadata.sync()
            metadata.close()
            
            response.success = True
            response.nodes_indexed = chunks_stored
            response.edges_indexed = 0
            
            logger.info(f"IndexGraph complete: {chunks_stored} chunks indexed")
            
            # Upload to GCS if enabled
            if Config.GCS_ENABLED and Config.GCS_BUCKET:
                try:
                    logger.info(f"Uploading index artifacts to GCS bucket: {Config.GCS_BUCKET}")
                    
                    # 1. Upload .usearch index
                    # Access private method _get_index_path via public base_path logic
                    index_path = os.path.join(self.vector_index.base_path, f"{book_id}.usearch")
                    if os.path.exists(index_path):
                        gcs_path = f"indexes/{book_id}.usearch"
                        upload_file_to_gcs(index_path, Config.GCS_BUCKET, gcs_path)
                    
                    # 2. Upload LMDB directory
                    lmdb_path = os.path.join(self.lmdb_base_path, book_id)
                    if os.path.exists(lmdb_path):
                        gcs_prefix = f"indexes/{book_id}_lmdb"
                        upload_dir_to_gcs(lmdb_path, Config.GCS_BUCKET, gcs_prefix)
                        
                except Exception as e:
                    logger.error(f"Failed to upload index artifacts to GCS: {e}")
            
        except FileNotFoundError as e:
            logger.error(f"File not found: {e}")
            response.success = False
            response.error_message = f"File not found: {e}"
            
        except json.JSONDecodeError as e:
            logger.error(f"Failed to parse JSON: {e}")
            response.success = False
            response.error_message = f"Failed to parse chunks file: {e}"
            
        except Exception as e:
            logger.error(f"IndexGraph failed: {e}", exc_info=True)
            response.success = False
            response.error_message = str(e)
        
        finally:
            # Cleanup temp files if they were downloaded
            if local_chunks_path and local_chunks_path != chunks_path and os.path.exists(local_chunks_path):
                try:
                    os.remove(local_chunks_path)
                except Exception:
                    pass
                    
            if local_embeddings_path and local_embeddings_path != embeddings_path and os.path.exists(local_embeddings_path):
                try:
                    os.remove(local_embeddings_path)
                except Exception:
                    pass
        
        return response
