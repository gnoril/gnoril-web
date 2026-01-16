"""
Graph Indexer Client - gRPC Client for Notifying C++ Indexer

Sends the graph file path to the C++ microservice so it can load
and index the graph data directly from the shared volume.
"""

import logging
import os

import grpc

from src.generated import gnoril_pb2
from src.generated import gnoril_pb2_grpc

logger = logging.getLogger(__name__)


def notify_cpp_indexer(
    book_id: str,
    title: str,
    user_id: str,
    graph_path: str,
    embeddings_path: str,
    cpp_addr: str,
    total_nodes: int = 0,
    total_edges: int = 0,
    vector_dimension: int = 768,
    timeout_seconds: int = 30,
) -> bool:
    """
    Notify C++ microservice to load and index a graph from file.
    
    Args:
        book_id: UUID of the book
        title: Book title
        user_id: Owner user ID
        graph_path: Path to _graph.json file (e.g., /app/uploads/user/book_graph.json)
        embeddings_path: Path to _sentence_embeddings.npy file
        cpp_addr: Address of C++ service (e.g., "cpp-indexer:50052")
        total_nodes: Number of nodes in graph
        total_edges: Number of edges in graph
        vector_dimension: Embedding vector dimension (default 768)
        timeout_seconds: RPC timeout
    
    Returns:
        True if successful, False otherwise
    """
    if not cpp_addr:
        logger.warning("No CPP_INDEXER_ADDR configured, skipping graph indexing")
        return False
    
    logger.info(f"Notifying C++ indexer at {cpp_addr} to load graph: {graph_path}")
    
    try:
        # Create authenticated channel (supports both local and Cloud Run)
        from src.grpc_auth import create_authenticated_channel
        channel = create_authenticated_channel(cpp_addr)
        stub = gnoril_pb2_grpc.GraphIndexingServiceStub(channel)
        
        # Build request
        request = gnoril_pb2.IndexGraphRequest(
            book_id=book_id,
            user_id=user_id,
            title=title,
            graph_path=graph_path,
            embeddings_path=embeddings_path,
            total_nodes=total_nodes,
            total_edges=total_edges,
            vector_dimension=vector_dimension,
        )
        
        # Call the service
        response = stub.IndexGraph(request, timeout=timeout_seconds)
        
        if response.success:
            logger.info(
                f"Graph indexing successful: "
                f"{response.nodes_indexed} nodes, {response.edges_indexed} edges indexed"
            )
            return True
        else:
            logger.error(f"Graph indexing failed: {response.error_message}")
            return False
            
    except grpc.RpcError as e:
        logger.error(f"gRPC error notifying indexer: {e.code()} - {e.details()}")
        return False
    except Exception as e:
        logger.error(f"Error notifying indexer: {e}")
        return False
