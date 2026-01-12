import grpc
import logging
import json
import gnoril_pb2
import gnoril_pb2_grpc

from llm_client import LLMClient
from graph_client import GraphClient
from data_layer_client import DataLayerClient

logger = logging.getLogger("ai-service")

class AIService(gnoril_pb2_grpc.AIServiceServicer):
    def __init__(self):
        self.llm = LLMClient()
        self.graph = GraphClient()
        self.data_layer = DataLayerClient()

    async def EmbedQuery(self, request, context):
        try:
            embedding = await self.llm.get_embedding(request.text)
            return gnoril_pb2.EmbedQueryResponse(embedding=embedding)
        except Exception as e:
            logger.error(f"EmbedQuery failed: {e}")
            context.set_code(grpc.StatusCode.INTERNAL)
            context.set_details(str(e))
            return gnoril_pb2.EmbedQueryResponse()

    async def StreamChat(self, request, context):
        full_response = ""  # Accumulate response for persistence
        refs_json = ""
        
        try:
            logger.info(f"StreamChat request: session={request.session_id}, book={request.book_id}")
            
            # 1. Load history from data-layer (if session_id provided)
            history = []
            if request.session_id:
                db_messages = await self.data_layer.list_chat_messages(request.session_id)
                for msg in db_messages:
                    history.append(gnoril_pb2.ChatMessage(role=msg.role, content=msg.content))
                logger.info(f"Loaded {len(history)} messages from session history")
            else:
                # Fallback to passed-in history
                history = list(request.history)
            
            # 2. Embed Query
            query_embedding = await self.llm.get_embedding(request.user_query)
            
            # 3. Search Graph (if book_id is present)
            references = []
            context_text = ""
            
            if request.book_id:
                graph_response = await self.graph.search(
                    book_id=request.book_id,
                    query_vector=query_embedding,
                    top_k=5, 
                    hops=1
                )
                
                if graph_response:
                    references = list(graph_response.nodes)
                    context_text = self._format_context(graph_response)
                    # Prepare refs_json for persistence
                    refs_json = json.dumps([{"id": n.id, "score": n.score} for n in references])
            
            # 4. Send References (First chunk)
            if references:
                yield gnoril_pb2.ChatResponse(content_delta="", references=references)
            
            # 5. Prepare LLM Messages
            messages = self._build_messages(history, request.user_query, context_text)
            
            # 6. Stream Generation & Accumulate
            async for delta in self.llm.stream_chat(messages):
                full_response += delta
                yield gnoril_pb2.ChatResponse(content_delta=delta)
            
            # 7. Persist messages to data-layer (if session_id provided)
            if request.session_id:
                # Save user message
                await self.data_layer.create_chat_message(
                    session_id=request.session_id,
                    role="user",
                    content=request.user_query
                )
                # Save assistant response
                await self.data_layer.create_chat_message(
                    session_id=request.session_id,
                    role="assistant",
                    content=full_response,
                    refs_json=refs_json
                )
                logger.info(f"Persisted messages to session {request.session_id}")
                
        except Exception as e:
            logger.error(f"StreamChat failed: {e}")
            context.set_code(grpc.StatusCode.INTERNAL)
            context.set_details(str(e))

    def _format_context(self, graph_response):
        # Deduplicate nodes by id
        nodes = {n.id: n for n in graph_response.nodes}
        
        text_parts = ["--- RETRIEVED CONTEXT FROM KNOWLEDGE GRAPH ---"]
        
        for node in nodes.values():
            try:
                meta = json.loads(node.metadata_json)
                text = meta.get('text', '')
                if text:
                    text_parts.append(f"[ID: {node.id}] (Score: {node.score:.2f}): {text}")
            except:
                pass
                
        if graph_response.edges:
            text_parts.append("\nRELATIONSHIPS:")
            for edge in graph_response.edges:
                text_parts.append(f"{edge.source} -> {edge.target} ({edge.relation})")
                
        text_parts.append("--- END CONTEXT ---\n")
        return "\n".join(text_parts)

    def _build_messages(self, history, current_query, context_text):
        # Gemini handles system instructions via config, but simplest way 
        # is to prepend to the final user prompt if not supported in chat session easily.
        
        system_prompt = "You are Gnoril AI, an intelligent assistant for analyzing books."
        
        messages = [{"role": "system", "content": system_prompt}]
        
        # Add history
        for msg in history:
            messages.append({"role": msg.role, "content": msg.content})
            
        # Add current query with context
        final_prompt = current_query
        if context_text:
            final_prompt = f"{system_prompt}\n\n{context_text}\n\nUser Question: {current_query}\n\nAnswer based on the context provided."
        else:
            final_prompt = f"{system_prompt}\n\nUser Question: {current_query}"
            
        messages.append({"role": "user", "content": final_prompt})
        
        return messages
