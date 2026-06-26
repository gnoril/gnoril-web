import grpc
import logging
import os
import json
import re
import gnoril_pb2
import gnoril_pb2_grpc

from llm_client import LLMClient
from graph_client import GraphClient
from data_layer_client import DataLayerClient

from agent.state import AgentState
from agent.graph import StateGraph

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

    async def _vector_retriever_adapter(self, state: AgentState) -> AgentState:
        """Adapter to use the existing GraphClient for vector retrieval"""
        query = state["user_query"]
        book_id = state["book_id"]
        user_id = state["user_id"]
        
        # We need an embedding. 
        # Ideally state has it, or we generate it here?
        # The service generated it before. Let's act as if we need to generate it 
        # or pass it in state if we want optimization.
        # But GraphClient needs embedding.
        
        embedding = await self.llm.get_embedding(query)
        
        graph_response = await self.graph.search(
            book_id=book_id,
            user_id=user_id,
            query_vector=embedding,
            top_k=5,
            hops=1
        )
        
        docs = []
        if graph_response:
             # Convert Graph nodes to Document format
             for node in graph_response.nodes:
                 try:
                     meta = json.loads(node.metadata_json)
                     text = meta.get('text', '')
                     docs.append({
                         "content": text,
                         "metadata": {
                             "id": node.id,
                             "score": node.score,
                             "metadata_json": node.metadata_json # Keep original for parsing later
                         }
                     })
                 except:
                     pass
        
        state["retrieved_docs"] = docs
        return state

    async def StreamChat(self, request, context):
        full_response = ""  # Accumulate response for persistence
        refs_json = ""
        
        try:
            logger.info(f"StreamChat request: session={request.session_id}, book={request.book_id}")
            
            # 1. Load history
            history = []
            if request.session_id:
                db_messages = await self.data_layer.list_chat_messages(request.session_id)
                for msg in db_messages:
                    history.append(gnoril_pb2.ChatMessage(role=msg.role, content=msg.content))
            else:
                history = list(request.history)
            
            # 2. Fetch context metadata & per-user LLM settings
            book_info = None
            reading_progress = None
            current_chapter_summary = None
            llm_config = None

            if request.user_id:
                try:
                    user_settings = await self.data_layer.get_user_settings(request.user_id)
                    if user_settings and user_settings.reader_config_json:
                        cfg = json.loads(user_settings.reader_config_json)
                        if isinstance(cfg, dict) and isinstance(cfg.get("llm"), dict):
                            llm_config = cfg["llm"]
                            logger.info(
                                f"Using user LLM settings: base_url={llm_config.get('baseUrl') or llm_config.get('base_url') or '(default)'}, "
                                f"model={llm_config.get('model') or '(default)'}"
                            )
                except Exception as e:
                    logger.warning(f"Failed to parse user LLM settings: {e}")
            
            if request.book_id:
                book_info = await self.data_layer.get_book(request.book_id)
                if request.user_id:
                    reading_progress = await self.data_layer.get_reading_progress(request.book_id, request.user_id)
                    
                    # Fetch TOC and Summaries to determine current chapter context
                    try:
                        retrieval_addr = os.environ.get("RETRIEVAL_LAYER_ADDR", "retrieval-layer:50053")
                        channel = grpc.aio.insecure_channel(retrieval_addr)
                        stub = gnoril_pb2_grpc.GraphSearchServiceStub(channel)
                        
                        # Parallel fetch
                        toc_resp = await stub.GetBookTOC(gnoril_pb2.GetBookTOCRequest(id=request.book_id))
                        summ_resp = await stub.GetChapterSummaries(gnoril_pb2.GetChapterSummariesRequest(book_id=request.book_id))
                        
                        if toc_resp.toc_json and summ_resp.summaries and reading_progress.current_cfi:
                            current_chapter_summary = self._find_current_chapter_summary(
                                toc_json=toc_resp.toc_json, 
                                summaries=summ_resp.summaries, 
                                current_cfi=reading_progress.current_cfi
                            )
                            if current_chapter_summary:
                                logger.info(f"Identified current chapter: {current_chapter_summary.chapter_name}")
                            else:
                                logger.info(f"Could not identify current chapter from CFI: {reading_progress.current_cfi}")
                                
                    except Exception as e:
                        logger.warning(f"Failed to fetch chapter context: {e}")
            
            # 3. Agentic Retrieval Workflow
            references = []
            context_text = ""
            
            if request.book_id and request.user_id:
                # ... (Agent Workflow execution remains same) ...
                # Initialize State
                rp_dict = None
                if reading_progress:
                    rp_dict = {
                        "current_cfi": reading_progress.current_cfi,
                        "progress_percent": reading_progress.progress_percent,
                    }

                initial_state: AgentState = {
                    "user_query": request.user_query,
                    "chat_history": [{"role": m.role, "content": m.content} for m in history],
                    "book_id": request.book_id,
                    "user_id": request.user_id,
                    "reading_progress": rp_dict,
                    "llm_config": llm_config,
                    "classification": None,
                    "agent_messages": [],
                    "tool_turns": 0,
                    "retrieved_docs": [],
                    "generation": None,
                    "steps": []
                }
                
                # Build Graph
                from agent.nodes import agent_node, tool_executor_node, should_continue
                
                workflow = StateGraph()
                workflow.add_node("agent", agent_node)
                workflow.add_node("tool_executor", tool_executor_node)
                
                workflow.set_entry_point("agent")
                workflow.add_conditional_edges("agent", should_continue)
                workflow.add_edge("tool_executor", "agent")
                
                # Execute (allow up to 12 tool-calling loops = 25 node executions)
                logger.info("Executing Agent Workflow...")
                final_state = await workflow.invoke(initial_state, max_steps=25)
                logger.info(f"Agent finished. Steps: {final_state.get('steps', [])}")
                
                # Process Results
                docs = final_state.get("retrieved_docs", [])
                
                # Convert back to protobuf NodeResult format for compatibility
                # We reuse 'NodeResult' struct even if it came from TOC
                for i, doc in enumerate(docs):
                    meta = doc.get("metadata", {})
                    # If from Vector Search, it has ID/Score
                    # If from TOC/Summary, we fabricate ID
                    source_type = meta.get("source", "unknown").lower()
                    ref_id = meta.get("id", f"{source_type}_{i}")
                    score = meta.get("score", 1.0)
                    
                    # Ensure metadata_json matches what frontend expects
                    # If it came from vector, it has metadata_json. 
                    # If from TOC/Summary, we construct it.
                    if "metadata_json" in meta:
                        meta_json_str = meta["metadata_json"]
                    else:
                        # Construct minimal metadata for TOC/Summary
                        meta_json_str = json.dumps({"text": doc["content"], "type": source_type})
                        
                    references.append(gnoril_pb2.NodeResult(
                        id=str(ref_id),
                        score=float(score),
                        metadata_json=meta_json_str
                    ))
                
                # Format context text for LLM
                context_text = "\n\n".join([f"[Source {i+1}] {doc['content']}" for i, doc in enumerate(docs)])
                refs_json = json.dumps([{"id": r.id, "score": r.score} for r in references])
                
            else:
                logger.info("Skipping agent workflow: missing book_id/user_id")

            # 4. Prepare LLM Messages
            messages = self._build_messages(history, request.user_query, context_text, references, book_info, reading_progress, current_chapter_summary)
            
            # 6. Stream Generation & Accumulate & Track Citations
            cited_indices = set()
            async for delta in self.llm.stream_chat(messages, llm_config=llm_config):
                full_response += delta
                yield gnoril_pb2.StreamChatResponse(content_delta=delta)
            
            # Extract citation markers [N] or [N, M] from full_response
            # We do this after streaming to avoid splitting issues and ensure comprehensive parsing
            for match in re.finditer(r'\[([\d,\s]+)\]', full_response):
                try:
                    # Parse "1, 2, 3" -> [1, 2, 3]
                    indices_str = match.group(1).replace(' ', '').split(',')
                    for idx_str in indices_str:
                        if idx_str:
                            cited_indices.add(int(idx_str))
                except ValueError:
                    continue
            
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
                        async for delta in self.llm.stream_chat(title_messages, llm_config=llm_config):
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
            
            # 8. Send only cited references at the end
            if references and cited_indices:
                # Filter to only cited chunks (1-indexed in LLM, 0-indexed in list)
                cited_refs = [references[i-1] for i in cited_indices if 1 <= i <= len(references)]
                if cited_refs:
                    logger.info(f"Sending {len(cited_refs)}/{len(references)} cited references: {sorted(cited_indices)}")
                    yield gnoril_pb2.StreamChatResponse(content_delta="", references=cited_refs)
                    # Update refs_json for persistence to only include cited chunks
                    refs_json = json.dumps([{"id": cited_refs[i].id, "score": cited_refs[i].score} for i in range(len(cited_refs))])
            elif references:
                # Fallback: if no citations detected, send all references (LLM forgot to cite)
                logger.warning(f"No citations found in response, sending all {len(references)} references as fallback")
                yield gnoril_pb2.StreamChatResponse(content_delta="", references=references)
                
        except Exception as e:
            logger.error(f"StreamChat failed: {e}")
            context.set_code(grpc.StatusCode.INTERNAL)
            context.set_details(str(e))

    def _find_current_chapter_summary(self, toc_json, summaries, current_cfi):
        """Find the chapter summary corresponding to the current reading position."""
        try:
            toc = json.loads(toc_json)
            if not toc:
                return None
            
            # Helper to parse CFI into comparable tuple
            # Format: epubcfi(/6/14!/4/2:0) -> (6, 14, 4, 2, 0)
            def parse_cfi(cfi_str):
                if not cfi_str:
                    return None
                # Extract all numbers
                nums = re.findall(r'\d+', cfi_str)
                return tuple(int(n) for n in nums)
            
            current_pos = parse_cfi(current_cfi)
            if not current_pos:
                return None
            
            # Filter TOC entries that have CFI and are "before" or "at" current position
            valid_entries = []
            for entry in toc:
                entry_cfi = entry.get('cfi')
                # Fallback: if 'cfi' missing but 'href' exists, we might parse href spine index if we knew it?
                # For now rely on 'cfi' which we added to ingestion
                vals = parse_cfi(entry_cfi)
                if vals:
                    valid_entries.append((vals, entry))
            
            if not valid_entries:
                return None
            
            # Sort by position
            valid_entries.sort(key=lambda x: x[0])
            
            # Find last entry where entry_pos <= current_pos
            current_chapter_index = None
            current_chapter_name = None
            
            for vals, entry in valid_entries:
                if vals <= current_pos:
                    current_chapter_name = entry.get('title')
                    current_chapter_index = entry.get('index')
                else:
                    break
            
            # Try matching by index first (reliable)
            if current_chapter_index is not None:
                if match := next((s for s in summaries if s.id == current_chapter_index), None):
                    return match
            
            # Fallback to name matching
            if current_chapter_name:
                if match := next((s for s in summaries if s.chapter_name == current_chapter_name), None):
                    return match
                 
            return None

        except Exception as e:
            logger.warning(f"Error finding current chapter: {e}")
            return None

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

    def _build_messages(self, history, current_query, context_text, references=None, book_info=None, reading_progress=None, current_chapter_summary=None):
        system_prompt = """You are Gnoril AI, an intelligent reading assistant helping users understand the book they are reading.

IMPORTANT RULES:
- Answer as if you have read the book yourself
- NEVER say "the context you provided", "based on the context", "chunk", "provided material", or similar technical terms
- Speak naturally about "the book", "this section", or "the text" when referencing book content
- Be concise and direct
- Don't list examples unless specifically asked
- If the question is about a general topic not covered in the book (like technical concepts, history, science, etc.), answer using your general knowledge without mentioning that it's not in the book
- Only reference the book when the question is specifically about book content

CITATION INSTRUCTIONS:
- When you use information from the book content below, cite it using [N] where N is the source number
- Place citations at the END of the sentence or claim: "The author discusses this topic [1]."
- You may cite multiple sources: "This is supported by several passages [1][2]."
- ONLY cite sources you actually reference in your answer
- DO NOT cite the [Book Info] block or [Location Code] as sources. Use that info for context only.
"""

        messages = [{"role": "system", "content": system_prompt}]
        
        # Add history
        for msg in history:
            messages.append({"role": msg.role, "content": msg.content})
            
        # Construct Book Metadata Block
        book_meta_block = ""
        if book_info:
            book_meta_block = f"[Book Info]\nTitle: {book_info.title}\nAuthor: {book_info.author}"
            if reading_progress and reading_progress.current_cfi:
                book_meta_block += f"\nUser Previous Location: {reading_progress.current_cfi}\n"
            
            # Inject Current Chapter Summary
            if current_chapter_summary:
                book_meta_block += f"\n[Current Chapter Context: {current_chapter_summary.chapter_name}]\n"
                book_meta_block += f"Summary: {current_chapter_summary.summary_text}\n"
                if current_chapter_summary.key_events:
                    book_meta_block += f"Key Events: {', '.join(current_chapter_summary.key_events)}\n"
            
            book_meta_block += "\n\n"
            logger.info(f"Injecting Book Info: {book_meta_block.strip()}")

        # Add current query with numbered context
        if context_text and references:
            # Format context with numbered citations
            numbered_context = []
            for idx, ref in enumerate(references, 1):
                # Extract text from metadata
                try:
                    import json
                    metadata = json.loads(ref.metadata_json)
                    text = metadata.get('text', '')
                    # Add location info if available
                    loc_info = ""
                    if metadata.get('epub_cfi_start'):
                        loc_info = f" [Location Code: {metadata.get('epub_cfi_start')}]"
                    
                    numbered_context.append(f"[{idx}]{loc_info} {text}")
                except:
                    pass
            
            context_block = "\n\n".join(numbered_context)
            final_prompt = f"""{book_meta_block}[Book Content]
{context_block}
[End Book Content]

Question: {current_query}

Answer naturally as if you've read the book. Use [N] citations when referencing the content above."""
        else:
            final_prompt = f"{book_meta_block}{current_query}"
            
        messages.append({"role": "user", "content": final_prompt})
        
        return messages

