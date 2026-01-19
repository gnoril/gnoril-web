import grpc
import logging
import gnoril_pb2
import gnoril_pb2_grpc
from config import Config
from grpc_utils import create_grpc_channel

logger = logging.getLogger("orchestration-layer")

class GraphClient:
    def __init__(self):
        # Use retrieval-layer service for read-only SearchGraph operations
        self.channel = create_grpc_channel(Config.RETRIEVAL_LAYER_ADDR, insecure=Config.RETRIEVAL_LAYER_INSECURE)
        self.stub = gnoril_pb2_grpc.GraphSearchServiceStub(self.channel)

    async def search(self, book_id: str, user_id: str, query_vector: list, top_k: int = 5, hops: int = 1):
        try:
            request = gnoril_pb2.SearchGraphRequest(
                book_id=book_id,
                user_id=user_id,
                query_vector=query_vector,
                top_k=top_k,
                graph_hops=hops
            )
            response = await self.stub.SearchGraph(request)
            return response
        except grpc.RpcError as e:
            logger.error(f"SearchGraph RPC failed: {e}")
            raise

    async def close(self):
        await self.channel.close()
