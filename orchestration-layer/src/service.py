import grpc
import logging
import json
import gnoril_pb2
import gnoril_pb2_grpc

from llm_client import LLMClient
from graph_client import GraphClient
from data_layer_client import DataLayerClient

logger = logging.getLogger("orchestration-layer")

class OrchestrationLayer(gnoril_pb2_grpc.AIServiceServicer):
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
            
            if request.book_id and request.user_id:
                logger.info(f"Searching graph for book_id={request.book_id} with query_vector dim={len(query_embedding)}")
                graph_response = await self.graph.search(
                    book_id=request.book_id,
                    user_id=request.user_id,
                    query_vector=query_embedding,
                    top_k=5, 
                    hops=1
                )
                
                if graph_response:
                    node_count = len(graph_response.nodes)
                    edge_count = len(graph_response.edges)
                    top_nodes_info = ", ".join([f"{n.id}({n.score:.2f})" for n in graph_response.nodes[:3]])
                    logger.info(f"Graph search received: {node_count} nodes, {edge_count} edges. Top nodes: {top_nodes_info}")
                    
                    references = list(graph_response.nodes)
                    context_text = self._format_context(graph_response)
                    # Prepare refs_json for persistence
                    refs_json = json.dumps([{"id": n.id, "score": n.score} for n in references])
                else:
                     logger.info("Graph search returned no response (empty).")
            else:
                 logger.info("Skipping graph search: book_id or user_id missing in request.")
            
            # 4. Send References (First chunk)
            if references:
                yield gnoril_pb2.StreamChatResponse(content_delta="", references=references)
            
            # 5. Prepare LLM Messages
            messages = self._build_messages(history, request.user_query, context_text)
            
            # 6. Stream Generation & Accumulate
            async for delta in self.llm.stream_chat(messages):
                full_response += delta
                yield gnoril_pb2.StreamChatResponse(content_delta=delta)
            
            # 7. Persist messages to data-layer (if session_id provided)
            if request.session_id:
                # Save user message - SKIPPING: Frontend already saves user message before calling stream
                # await self.data_layer.create_chat_message(
                #     session_id=request.session_id,
                #     role="user",
                #     content=request.user_query
                # )
                # Save assistant response
                await self.data_layer.create_chat_message(
                    session_id=request.session_id,
                    role="assistant",
                    content=full_response,
                    refs_json=refs_json
                )
                logger.info(f"Persisted messages to session {request.session_id}")
                
                # 8. Auto-generate session name after first Q&A (if no assistant messages in history)
                # Note: History was loaded BEFORE current messages were persisted, so it won't include this assistant message
                # This check correctly identifies the first Q&A
                has_assistant_messages_in_history = any(msg.role == "assistant" for msg in history)
                if not has_assistant_messages_in_history:
                    try:
                        logger.info("Generating session title for first Q&A")
                        # Generate concise session title using LLM
                        title_prompt = f"""Based on this conversation, generate a concise 3-5 word title that captures the main topic.

User: {request.user_query}
Assistant: {full_response[:200]}...

Title (3-5 words only, no quotes):"""
                        
                        title_messages = [{"role": "user", "content": title_prompt}]
                        generated_title = ""
                        async for delta in self.llm.stream_chat(title_messages):
                            generated_title += delta
                        
                        # Clean and limit title
                        generated_title = generated_title.strip().replace('"', '').replace("'", "").strip()
                        # Remove any leading/trailing quotes or colons
                        generated_title = generated_title.strip('":').strip()
                        if len(generated_title) > 50:
                            generated_title = generated_title[:50].strip()
                        
                        if generated_title:
                            # Update session title - this will overwrite any temporary title set by frontend
                            result = await self.data_layer.update_chat_session(request.session_id, generated_title)
                            if result:
                                logger.info(f"Auto-generated session title: '{generated_title}' (session: {request.session_id})")
                            else:
                                logger.warning(f"Failed to update session title - update_chat_session returned None")
                        else:
                            logger.warning("Generated title was empty, skipping update")
                    except Exception as e:
                        logger.warning(f"Failed to auto-generate session title: {e}", exc_info=True)
                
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
        system_prompt = """You are Gnoril AI, an intelligent reading assistant helping users understand the book they are reading.

IMPORTANT RULES:
- Answer as if you have read the book yourself
- NEVER say "the context you provided", "based on the context", "chunk", "provided material", or similar technical terms
- NEVER say "I couldn't find this in the provided context" or similar disclaimers
- Speak naturally about "the book", "this section", or "the text" when referencing book content
- Be concise and direct
- Don't list examples unless specifically asked
- If the question is about a general topic not covered in the book (like technical concepts, history, science, etc.), answer using your general knowledge without mentioning that it's not in the book
- Only reference the book when the question is specifically about book content
"""
        
        messages = [{"role": "system", "content": system_prompt}]
        
        # Add history
        for msg in history:
            messages.append({"role": msg.role, "content": msg.content})
            
        # Add current query with context (hidden from AI's perspective)
        if context_text:
            final_prompt = f"""[Book Content]
{context_text}
[End Book Content]

Question: {current_query}

Answer naturally as if you've read the book. Do not reference "context" or "chunks"."""
        else:
            final_prompt = current_query
            
        messages.append({"role": "user", "content": final_prompt})
        
        return messages

