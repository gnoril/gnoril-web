import grpc
import logging
import gnoril_pb2
import gnoril_pb2_grpc
from config import Config

logger = logging.getLogger("ai-service")

class GraphClient:
    def __init__(self):
        # Establish async channel
        self.channel = grpc.aio.insecure_channel(Config.CPP_INDEXER_ADDR)
        self.stub = gnoril_pb2_grpc.GraphIngestionServiceStub(self.channel)

    async def search(self, book_id: str, query_vector: list, top_k: int = 5, hops: int = 1):
        try:
            request = gnoril_pb2.SearchGraphRequest(
                book_id=book_id,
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
