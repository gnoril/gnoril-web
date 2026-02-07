"""Main entry point for the Python index layer gRPC server."""
import logging
import os
import sys
from concurrent import futures

import grpc

# Add src to path
sys.path.insert(0, os.path.dirname(__file__))

from config import Config
from vector_index import VectorIndex
from indexing_service import GraphIndexingServiceImpl
from search_service import GraphSearchServiceImpl

# Import generated proto
sys.path.insert(0, os.path.join(os.path.dirname(__file__), 'generated'))
from generated import gnoril_pb2_grpc

# Configure logging
logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s - %(name)s - %(levelname)s - %(message)s'
)
logger = logging.getLogger(__name__)


def serve():
    """Start the gRPC servers."""
    
    # Create shared vector index
    vector_index = VectorIndex()
    
    # Create service implementations
    indexing_service = GraphIndexingServiceImpl(vector_index)
    search_service = GraphSearchServiceImpl(vector_index)
    
    # Create thread pool
    max_workers = int(os.environ.get("GRPC_MAX_WORKERS", "10"))
    
    # Create and configure the server
    server = grpc.server(futures.ThreadPoolExecutor(max_workers=max_workers))
    
    # Add services
    gnoril_pb2_grpc.add_GraphIndexingServiceServicer_to_server(indexing_service, server)
    gnoril_pb2_grpc.add_GraphSearchServiceServicer_to_server(search_service, server)
    
    # Listen on both ports
    indexing_port = Config.INDEXING_PORT
    search_port = Config.SEARCH_PORT
    
    server.add_insecure_port(f'[::]:{indexing_port}')
    server.add_insecure_port(f'[::]:{search_port}')
    
    logger.info(f"Index Layer (Python) starting...")
    logger.info(f"  GraphIndexingService on port {indexing_port}")
    logger.info(f"  GraphSearchService on port {search_port}")
    logger.info(f"  Data path: {Config.DATA_PATH}")
    logger.info(f"  Vector dimension: {Config.VECTOR_DIMENSION}")
    
    server.start()
    logger.info("Server started successfully")
    
    server.wait_for_termination()


if __name__ == '__main__':
    serve()
