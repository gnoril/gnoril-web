import grpc
import logging
import gnoril_pb2
import gnoril_pb2_grpc
from config import Config

logger = logging.getLogger("ai-service")

class DataLayerClient:
    def __init__(self):
        self.channel = grpc.aio.insecure_channel(Config.DATA_LAYER_ADDR)
        self.stub = gnoril_pb2_grpc.DataLayerServiceStub(self.channel)

    async def list_chat_messages(self, session_id: str, page_size: int = 50):
        """Fetch chat history for a session."""
        try:
            request = gnoril_pb2.ListChatMessagesRequest(
                session_id=session_id,
                page_size=page_size
            )
            response = await self.stub.ListChatMessages(request)
            return list(response.messages)
        except grpc.RpcError as e:
            logger.error(f"ListChatMessages failed: {e}")
            return []

    async def create_chat_message(self, session_id: str, role: str, content: str, refs_json: str = ""):
        """Save a chat message to the session."""
        try:
            request = gnoril_pb2.CreateChatMessageRequest(
                session_id=session_id,
                role=role,
                content=content,
                refs_json=refs_json
            )
            response = await self.stub.CreateChatMessage(request)
            return response
        except grpc.RpcError as e:
            logger.error(f"CreateChatMessage failed: {e}")
            return None

    async def close(self):
        await self.channel.close()
