"""
Simple client to notify index-layer about new chunks during ingestion.
"""
import os
import logging
import grpc

logger = logging.getLogger(__name__)

def notify_vector_layer(book_id: str, user_id: str, chunks_path: str, 
                        embeddings_path: str, cpp_addr: str, num_chunks: int):
    """Notify index-layer to index the chunks."""
    
    # Import generated proto (path added in processor.py)
    from src.generated import gnoril_pb2
    from src.generated import gnoril_pb2_grpc
    from src.grpc_auth import create_authenticated_channel
    
    logger.info(f"Notifying index-layer at {cpp_addr} for book {book_id}...")
    
    channel = create_authenticated_channel(cpp_addr)
    stub = gnoril_pb2_grpc.GraphIndexingServiceStub(channel)
    
    request = gnoril_pb2.IndexGraphRequest(
        book_id=book_id,
        user_id=user_id,
        graph_path=chunks_path,  # Reusing field for chunks path
        embeddings_path=embeddings_path,
        total_nodes=num_chunks,
        total_edges=0  # No edges in simplified model
    )
    
    response = stub.IndexGraph(request)
    
    if response.success:
        logger.info(f"Index Layer processed {response.nodes_indexed} chunks")
    else:
        logger.error(f"Index Layer indexing failed: {response.error_message}")
        raise Exception(response.error_message)
