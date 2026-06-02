import grpc
import logging
import gnoril_pb2
import gnoril_pb2_grpc
from config import Config
from grpc_utils import create_grpc_channel

logger = logging.getLogger("orchestration-layer")

class DataLayerClient:
    def __init__(self):
        self.channel = create_grpc_channel(Config.DATA_LAYER_ADDR, insecure=Config.DATA_LAYER_INSECURE)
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

    async def update_chat_session(self, session_id: str, title: str):
        """Update a chat session's title."""
        try:
            request = gnoril_pb2.UpdateChatSessionRequest(
                id=session_id,
                title=title
            )
            response = await self.stub.UpdateChatSession(request)
            return response
        except grpc.RpcError as e:
            logger.error(f"UpdateChatSession failed: {e}")
            return None

    async def get_book(self, book_id: str):
        """Fetch book details by ID."""
        try:
            request = gnoril_pb2.GetBookRequest(id=book_id)
            book = await self.stub.GetBook(request)
            return book
        except grpc.RpcError as e:
            logger.error(f"GetBook failed: {e}")
            return None

    async def get_reading_progress(self, book_id: str, user_id: str):
        """Fetch reading progress for a user on a book."""
        try:
            request = gnoril_pb2.GetReadingProgressRequest(
                book_id=book_id,
                user_id=user_id
            )
            progress = await self.stub.GetReadingProgress(request)
            return progress
        except grpc.RpcError as e:
            if e.code() != grpc.StatusCode.NOT_FOUND:
                logger.error(f"GetReadingProgress failed: {e}")
            return None

    async def list_annotations(self, book_id: str, user_id: str, annotation_type: str = None, page_size: int = 50):
        """Fetch user's highlights and inline notes for a book."""
        try:
            kwargs = {
                "book_id": book_id,
                "user_id": user_id,
                "page_size": page_size,
            }
            if annotation_type:
                kwargs["type"] = annotation_type
            request = gnoril_pb2.ListAnnotationsRequest(**kwargs)
            response = await self.stub.ListAnnotations(request)
            return list(response.annotations)
        except grpc.RpcError as e:
            logger.error(f"ListAnnotations failed: {e}")
            return []

    async def list_notes(self, book_id: str, user_id: str, page_size: int = 50):
        """Fetch user's standalone notes for a book."""
        try:
            request = gnoril_pb2.ListNotesRequest(
                book_id=book_id,
                user_id=user_id,
                page_size=page_size,
            )
            response = await self.stub.ListNotes(request)
            return list(response.notes)
        except grpc.RpcError as e:
            logger.error(f"ListNotes failed: {e}")
            return []

    async def create_note(self, book_id: str, user_id: str, title: str, content: str):
        """Create a standalone note for the user on a book."""
        try:
            request = gnoril_pb2.CreateNoteRequest(
                book_id=book_id,
                user_id=user_id,
                title=title,
                content=content,
            )
            return await self.stub.CreateNote(request)
        except grpc.RpcError as e:
            logger.error(f"CreateNote failed: {e}")
            return None

    async def list_books(self, user_id: str, page_size: int = 50):
        """List books in the user's library."""
        try:
            request = gnoril_pb2.ListBooksRequest(
                user_id=user_id,
                page_size=page_size,
            )
            response = await self.stub.ListBooks(request)
            return list(response.books)
        except grpc.RpcError as e:
            logger.error(f"ListBooks failed: {e}")
            return []

    async def get_user_settings(self, user_id: str):
        """Fetch user settings (including reader_config_json with optional LLM config)."""
        try:
            request = gnoril_pb2.GetUserSettingsRequest(user_id=user_id)
            return await self.stub.GetUserSettings(request)
        except grpc.RpcError as e:
            logger.error(f"GetUserSettings failed: {e}")
            return None

    async def close(self):
        await self.channel.close()
