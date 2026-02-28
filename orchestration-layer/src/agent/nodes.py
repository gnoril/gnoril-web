import logging
import os
import json
from typing import List, Dict, Any

from .state import AgentState
from .tools import tools_schema, get_book_toc, get_chapter_summaries

from llm_client import LLMClient
from graph_client import GraphClient

logger = logging.getLogger(__name__)

# Module-level singletons — initialised once at server startup via init_singletons().
_llm_client: LLMClient = None
_graph_client: GraphClient = None

def init_singletons():
    """Call this once during server startup to pre-load the embedding model
    and open the gRPC channel before the first request arrives."""
    global _llm_client, _graph_client
    logger.info("Pre-loading LLMClient (embedding model) and GraphClient...")
    _llm_client = LLMClient()
    _graph_client = GraphClient()
    logger.info("Singletons ready.")

def _get_llm_client() -> LLMClient:
    return _llm_client

def _get_graph_client() -> GraphClient:
    return _graph_client

async def agent_node(state: AgentState) -> AgentState:
    """
    Invokes the LLM with tools to decide on the next step.
    """
    logger.info("--- Agent Node ---")
    
    llm = _get_llm_client()
    
    # System prompt that instructs the agent to use tools
    system_prompt = """You are a reading assistant helping users with questions about a book they are reading.

IMPORTANT: You have access to the following tools to help answer questions:
1. search_book_content(query) - Search the book's content for relevant passages. USE THIS for any question about the book's content.
2. get_book_toc(book_id) - Get the table of contents
3. get_chapter_summaries(book_id) - Get chapter summaries

RULES:
- For ANY question about the book content, names, events, or topics - ALWAYS use search_book_content first
- Even for single word queries like "sampath" or "chapter 1" - search the book content
- Do NOT answer from memory - always search first
- After searching, synthesize the results into a helpful answer

The user is currently reading a book's content. Always search before answering."""
    
    # Construct messages with system prompt
    messages = [{"role": "system", "content": system_prompt}]
    messages.extend(list(state["chat_history"]))
    
    # Build user message with tool outputs if available
    user_content = state["user_query"]
    
    if state.get("tool_outputs"):
        # Include tool results in the context for the LLM
        tool_context = "\n\n[SEARCH RESULTS FROM BOOK]:\n"
        for output in state["tool_outputs"]:
            result = output.get("content", "")
            if result and result != "No results found.":
                tool_context += f"\n{result}\n"
        
        if tool_context.strip() != "[SEARCH RESULTS FROM BOOK]:":
            user_content = f"Based on my search of the book, here's what I found:\n{tool_context}\n\nNow answer the user's question: {state['user_query']}"
        
    messages.append({"role": "user", "content": user_content})
            
    # Call LLM with tools
    # We use Google's proto-based Tool/Function definition or the high-level one provided in tools.py
    # The SDK expects 'tools' as a list of Functions or Tool objects
    # Our schema in tools.py is JSON schema.
    # The new SDK might need conversion or simple list of callables if using `tools` arg nicely.
    # Let's try passing the functions directly if the SDK supports it, or use the schema.
    # The `chat_with_tools` implementation we added takes `tools` and passes it to `GenerativeModel`.
    # `GenerativeModel` tools arg typically accepts an object convertible to Tool.
    
    # For now, let's assume we pass the high-level tool definitions from tools.py
    # If using simplified SDK:
    from google.generativeai.types import FunctionDeclaration, Tool

    # Convert our JSON schema to FunctionDeclaration if needed, or if SDK accepts schema dicts.
    # A safer bet with the current SDK is often to pass the schema.
    
    # Actually, simpler: define the tool definitions here using the google.ai.generativelanguage types
    # or just pass the functions themselves if using Python Function Calling support?
    # Python function calling support is great. Let's rely on that if simpler.
    # But we defined `get_book_toc` etc.
    # Let's assume we pass the functions themselves to `tools`?
    # `tools=[get_book_toc, get_chapter_summaries]`
    # But `search_book_content` is not defined as a function yet (it was an adapter).
    # We need to define `search_book_content` and inject dependencies.
    
    # WORKAROUND: For this iteration, let's use the functions we defined in tools.py
    # and handle vector search inside the tool executor or define a wrapper.
    
    # Dynamic tool binding for vector search (needs state info) -- not easy.
    # Better: The tool takes (query, book_id). The agent knows book_id from context/prompt?
    # Or we inject it.
    
    # Let's pass the functions.
    tool_list = [get_book_toc, get_chapter_summaries]
    
    # We need a vector search tool that takes book_id.
    async def search_book_content(query: str, book_id: str = None):
        """Search the book content."""
        if not book_id:
             book_id = state["book_id"] # Implicitly use current book if not provided
        
        graph_client = _get_graph_client()
        embed_client = _get_llm_client()
        embedding = await embed_client.get_embedding(query)
        
        resp = await graph_client.search(book_id, state["user_id"], embedding, top_k=5)
        
        results = []
        for node in resp.nodes:
             try:
                 meta = json.loads(node.metadata_json)
                 results.append(meta.get('text', ''))
             except: pass
        return "\n\n".join(results)

    tool_list.append(search_book_content)

    response = await llm.chat_with_tools(messages, tools=tool_list)
    
    # Check for function calls
    # response.parts may contain function_call
    tool_calls = []
    
    for part in response.parts:
        if fn := part.function_call:
            tool_calls.append({
                "name": fn.name,
                "args": dict(fn.args)
            })
            
    if tool_calls:
        logger.info(f"LLM requested tools: {[t['name'] for t in tool_calls]}")
        state["tool_calls"] = tool_calls
    else:
        # Final answer found
        state["generation"] = response.text
        state["tool_calls"] = None
        
    return state


async def tool_executor_node(state: AgentState) -> AgentState:
    """Executes the requested tools."""
    logger.info("--- Tool Executor ---")
    
    calls = state.get("tool_calls", [])
    outputs = []
    new_docs = []
    
    for call in calls:
        name = call["name"]
        args = call["args"]
        
        result = "Error: Tool not found"
        
        if name == "get_book_toc":
            book_id = args.get("book_id", state["book_id"])
            result = await get_book_toc(book_id)
            new_docs.append({"content": result, "metadata": {"source": "TOC", "type": "structure"}})
            
        elif name == "get_chapter_summaries":
            book_id = args.get("book_id", state["book_id"])
            result = await get_chapter_summaries(book_id)
            new_docs.append({"content": result, "metadata": {"source": "Summaries", "type": "structure"}})

        elif name == "search_book_content":
            query = args.get("query")
            book_id = args.get("book_id", state["book_id"])
            
            # Ad-hoc execution of search (since we can't easily serialize the local func)
            graph_client = _get_graph_client()
            llm_client = _get_llm_client()
            embedding = await llm_client.get_embedding(query)
            resp = await graph_client.search(book_id, state["user_id"], embedding, top_k=5)
            
            # Format results for the LLM
            search_texts = []
            for node in resp.nodes:
                try:
                    meta = json.loads(node.metadata_json)
                    text = meta.get('text', '')
                    search_texts.append(f"[Score: {node.score:.2f}] {text}")
                    
                    # Store as retrieved doc
                    new_docs.append({
                        "content": text, 
                        "metadata": {
                            "id": node.id, 
                            "score": node.score, 
                            "metadata_json": node.metadata_json,
                            "source": "vector"
                        }
                    })
                except: pass
            
            result = "\n".join(search_texts) if search_texts else "No results found."

        outputs.append({
            "name": name,
            "content": result
        })
        
    state["tool_outputs"] = outputs
    state["tool_calls"] = None # Clear calls
    
    # Append new docs to history
    existing = state.get("retrieved_docs", [])
    state["retrieved_docs"] = existing + new_docs
    
    return state

def should_continue(state: AgentState) -> str:
    """Router logic."""
    if state.get("tool_calls"):
        return "tool_executor"
    return "__END__"

