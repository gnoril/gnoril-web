import grpc
import logging
import gnoril_pb2
import gnoril_pb2_grpc
from config import Config
from grpc_utils import create_grpc_channel

logger = logging.getLogger("orchestration-layer")


class GraphClient:
    def __init__(self):
        self.channel = create_grpc_channel(Config.RETRIEVAL_LAYER_ADDR, insecure=Config.RETRIEVAL_LAYER_INSECURE)
        self.stub = gnoril_pb2_grpc.GraphSearchServiceStub(self.channel)

    async def search(
        self,
        book_id: str,
        user_id: str,
        query_vector: list,
        top_k: int = 5,
        hops: int = 1,
        chapter_name: str = "",
        max_chunk_id: int = 0,
        query_text: str = "",
    ):
        try:
            request = gnoril_pb2.SearchGraphRequest(
                book_id=book_id,
                user_id=user_id,
                query_vector=query_vector,
                top_k=top_k,
                graph_hops=hops,
                chapter_name=chapter_name or "",
                max_chunk_id=max_chunk_id or 0,
                query_text=query_text or "",
            )
            return await self.stub.SearchGraph(request)
        except grpc.RpcError as e:
            logger.error(f"SearchGraph RPC failed: {e}")
            raise

    async def get_chunks_by_range(self, book_id: str, user_id: str, start_chunk_id: int, end_chunk_id: int):
        try:
            request = gnoril_pb2.GetChunksByRangeRequest(
                book_id=book_id,
                user_id=user_id,
                start_chunk_id=start_chunk_id,
                end_chunk_id=end_chunk_id,
            )
            return await self.stub.GetChunksByRange(request)
        except grpc.RpcError as e:
            logger.error(f"GetChunksByRange RPC failed: {e}")
            raise

    async def get_chapter_chunks(
        self,
        book_id: str,
        user_id: str,
        chapter_name: str,
        offset: int = 0,
        limit: int = 8,
    ):
        try:
            request = gnoril_pb2.GetChapterChunksRequest(
                book_id=book_id,
                user_id=user_id,
                chapter_name=chapter_name,
                offset=offset,
                limit=limit,
            )
            return await self.stub.GetChapterChunks(request)
        except grpc.RpcError as e:
            logger.error(f"GetChapterChunks RPC failed: {e}")
            raise

    async def search_exact_text(
        self,
        book_id: str,
        user_id: str,
        query_text: str,
        top_k: int = 5,
        chapter_name: str = "",
        max_chunk_id: int = 0,
    ):
        try:
            request = gnoril_pb2.SearchExactTextRequest(
                book_id=book_id,
                user_id=user_id,
                query_text=query_text,
                top_k=top_k,
                chapter_name=chapter_name or "",
                max_chunk_id=max_chunk_id or 0,
            )
            return await self.stub.SearchExactText(request)
        except grpc.RpcError as e:
            logger.error(f"SearchExactText RPC failed: {e}")
            raise

    async def get_passage_by_progress(
        self,
        book_id: str,
        user_id: str,
        current_cfi: str = "",
        progress_percent: int = 0,
        window: int = 3,
    ):
        try:
            request = gnoril_pb2.GetPassageByProgressRequest(
                book_id=book_id,
                user_id=user_id,
                current_cfi=current_cfi or "",
                progress_percent=progress_percent or 0,
                window=window,
            )
            return await self.stub.GetPassageByProgress(request)
        except grpc.RpcError as e:
            logger.error(f"GetPassageByProgress RPC failed: {e}")
            raise

    async def get_book_toc(self, book_id: str):
        try:
            return await self.stub.GetBookTOC(gnoril_pb2.GetBookTOCRequest(id=book_id))
        except grpc.RpcError as e:
            logger.error(f"GetBookTOC RPC failed: {e}")
            raise

    async def get_chapter_summaries(self, book_id: str):
        try:
            return await self.stub.GetChapterSummaries(gnoril_pb2.GetChapterSummariesRequest(book_id=book_id))
        except grpc.RpcError as e:
            logger.error(f"GetChapterSummaries RPC failed: {e}")
            raise

    async def close(self):
        await self.channel.close()
