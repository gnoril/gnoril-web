import logging
import json
from typing import List, Dict, Any, Optional

from .state import AgentState

from llm_client import LLMClient
from graph_client import GraphClient
from data_layer_client import DataLayerClient

logger = logging.getLogger(__name__)

MAX_TOOL_TURNS = 12

# Module-level singletons — initialised once at server startup via init_singletons().
_llm_client: Optional[LLMClient] = None
_graph_client: Optional[GraphClient] = None
_data_layer_client: Optional[DataLayerClient] = None


def init_singletons():
    """Call once during server startup to pre-load the embedding model and gRPC clients."""
    global _llm_client, _graph_client, _data_layer_client
    logger.info("Pre-loading LLMClient, GraphClient, and DataLayerClient...")
    _llm_client = LLMClient()
    _graph_client = GraphClient()
    _data_layer_client = DataLayerClient()
    logger.info("Singletons ready.")


def _get_llm_client() -> LLMClient:
    return _llm_client


def _get_graph_client() -> GraphClient:
    return _graph_client


def _get_data_layer_client() -> DataLayerClient:
    return _data_layer_client


SYSTEM_PROMPT = """You are a smart reading assistant helping a user understand and explore a book they are reading.

You have access to tools for navigating the book, reading chapters progressively by chunk index, searching semantically or by exact text, checking the user's current reading position, and reading/saving the user's highlights and notes.

STRATEGY:
1. For chapter-level requests (e.g. "summarize Introduction", "what happens in Chapter 3"):
   - Call `get_book_toc` if you aren't sure of the exact chapter name or size.
   - Call `get_chapter_chunks(chapter_name, offset=0, limit=8)` to start reading the chapter.
   - If the chapter has more chunks than returned and you need broader coverage, call `get_chapter_chunks` with the next `offset` or `get_chunks_by_range(start_chunk_id, end_chunk_id)` to pull additional chunks before answering.
2. For specific questions about events, themes, or characters:
   - Use `search_book_content(query)` (optionally scoped by `chapter_name`, or `spoiler_free=true` if the user doesn't want spoilers past where they are reading).
   - For exact names, quotes, or rare phrases, use `search_exact_text(query)`.
   - When a retrieved chunk (e.g. Chunk 23) looks cut off or needs surrounding scene context, call `get_chunks_by_range(start_chunk_id, end_chunk_id)` to read adjacent chunks.
3. For "what am I reading right now?" / "explain this passage":
   - Call `get_current_reading_passage(window=3)`.
4. For highlights, notes, or library questions:
   - Use `get_user_annotations`, `get_user_notes`, `create_note` (only when the user asks to save a note), or `list_user_books`.
5. Once you have gathered sufficient passages to answer thoroughly, STOP calling tools and provide a concise response. Do not call the same tool with the same arguments repeatedly."""


OPENAI_TOOLS = [
    {
        "type": "function",
        "function": {
            "name": "search_book_content",
            "description": "Semantic + keyword search across the book's text. Returns chunks with their chunk_id and chapter_name.",
            "parameters": {
                "type": "object",
                "properties": {
                    "query": {
                        "type": "string",
                        "description": "The semantic search query.",
                    },
                    "chapter_name": {
                        "type": "string",
                        "description": "Optional chapter title to restrict search to.",
                    },
                    "spoiler_free": {
                        "type": "boolean",
                        "description": "If true, only search up to the user's current reading position.",
                    },
                    "top_k": {
                        "type": "integer",
                        "description": "Number of chunks to return (default 5, max 12).",
                    },
                },
                "required": ["query"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "search_exact_text",
            "description": "Exact keyword, character name, or quote search using substring + BM25 matching.",
            "parameters": {
                "type": "object",
                "properties": {
                    "query": {
                        "type": "string",
                        "description": "Exact word, character name, or phrase to search for.",
                    },
                    "chapter_name": {
                        "type": "string",
                        "description": "Optional chapter title to restrict search to.",
                    },
                    "spoiler_free": {
                        "type": "boolean",
                        "description": "If true, only search up to the user's current reading position.",
                    },
                    "top_k": {
                        "type": "integer",
                        "description": "Number of chunks to return (default 5, max 12).",
                    },
                },
                "required": ["query"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "get_book_toc",
            "description": "Get the Table of Contents of the book, including each chapter's chunk_id range and chunk count.",
            "parameters": {
                "type": "object",
                "properties": {},
                "required": [],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "get_chapter_chunks",
            "description": "Fetch sequential chunks belonging to a specific chapter (paginated). Use offset/limit to read through a chapter progressively.",
            "parameters": {
                "type": "object",
                "properties": {
                    "chapter_name": {
                        "type": "string",
                        "description": "Chapter title (e.g. 'Introduction', 'Chapter 1').",
                    },
                    "offset": {
                        "type": "integer",
                        "description": "0-based offset within the chapter's chunks (default 0).",
                    },
                    "limit": {
                        "type": "integer",
                        "description": "Number of chunks to fetch (default 8, max 20).",
                    },
                },
                "required": ["chapter_name"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "get_chunks_by_range",
            "description": "Fetch sequential chunks by chunk_id range [start_chunk_id, end_chunk_id] to expand context around a hit or read further in the book (max 20 chunks per call).",
            "parameters": {
                "type": "object",
                "properties": {
                    "start_chunk_id": {
                        "type": "integer",
                        "description": "Starting chunk_id (inclusive).",
                    },
                    "end_chunk_id": {
                        "type": "integer",
                        "description": "Ending chunk_id (inclusive).",
                    },
                },
                "required": ["start_chunk_id", "end_chunk_id"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "get_current_reading_passage",
            "description": "Fetch the passage at the user's current reading position along with surrounding chunks.",
            "parameters": {
                "type": "object",
                "properties": {
                    "window": {
                        "type": "integer",
                        "description": "Number of chunks before and after the current chunk to include (default 3, max 8).",
                    }
                },
                "required": [],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "get_chapter_summaries",
            "description": "Get pre-computed chapter summaries if available for this book.",
            "parameters": {
                "type": "object",
                "properties": {},
                "required": [],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "get_user_annotations",
            "description": "Get the user's highlights and inline notes for the current book.",
            "parameters": {
                "type": "object",
                "properties": {
                    "type": {
                        "type": "string",
                        "description": "Optional filter: 'highlight' or 'note'.",
                    },
                    "chapter_title": {
                        "type": "string",
                        "description": "Optional chapter title filter.",
                    },
                },
                "required": [],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "get_user_notes",
            "description": "Get the user's standalone notes saved for the current book.",
            "parameters": {
                "type": "object",
                "properties": {},
                "required": [],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "create_note",
            "description": "Save a new standalone note for the user on the current book. Only call when the user explicitly asks to save a note.",
            "parameters": {
                "type": "object",
                "properties": {
                    "title": {
                        "type": "string",
                        "description": "Short title for the note.",
                    },
                    "content": {
                        "type": "string",
                        "description": "Markdown/text body of the note.",
                    },
                },
                "required": ["title", "content"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "list_user_books",
            "description": "List all books in the user's library.",
            "parameters": {
                "type": "object",
                "properties": {},
                "required": [],
            },
        },
    },
]


def _format_chunk_line(node) -> tuple[str, dict]:
    """Format a NodeResult for the LLM and return (formatted_str, doc_entry)."""
    try:
        meta = json.loads(node.metadata_json)
    except Exception:
        meta = {}
    chunk_id = meta.get("chunk_id", node.id)
    chapter = meta.get("chapter_name") or "Unknown"
    text = meta.get("text", "")
    line = f"[Chunk {chunk_id} | Chapter: {chapter} | Score: {node.score:.2f}]\n{text}"
    doc = {
        "content": text,
        "metadata": {
            "id": node.id,
            "score": node.score,
            "metadata_json": node.metadata_json,
            "source": "vector",
        },
    }
    return line, doc


async def _resolve_current_chunk_id(graph_client: GraphClient, state: AgentState) -> int:
    """Map the user's reading_progress to a chunk_id (for spoiler-free filtering)."""
    rp = state.get("reading_progress") or {}
    cfi = rp.get("current_cfi") or ""
    pct = rp.get("progress_percent") or 0
    if not cfi and not pct:
        return 0
    try:
        resp = await graph_client.get_passage_by_progress(
            book_id=state["book_id"],
            user_id=state["user_id"],
            current_cfi=cfi,
            progress_percent=int(pct),
            window=0,
        )
        return resp.matched_chunk_id or 0
    except Exception as e:
        logger.warning(f"Failed to resolve current chunk_id for spoiler guard: {e}")
        return 0


async def agent_node(state: AgentState) -> AgentState:
    """Invokes the LLM with tools to decide on the next retrieval step or finish."""
    turn = state.get("tool_turns", 0)
    logger.info(f"--- Agent Node (turn {turn}/{MAX_TOOL_TURNS}) ---")

    llm = _get_llm_client()

    # Initialize running OpenAI conversation on first turn
    if not state.get("agent_messages"):
        messages: List[Dict[str, Any]] = [{"role": "system", "content": SYSTEM_PROMPT}]
        # Include recent chat history for conversational context (last 6 messages)
        for msg in list(state.get("chat_history", []))[-6:]:
            messages.append({"role": msg["role"], "content": msg["content"]})
        messages.append({"role": "user", "content": state["user_query"]})
        state["agent_messages"] = messages
        state["tool_turns"] = 0

    # If we hit the tool-turn limit, stop requesting tools
    if turn >= MAX_TOOL_TURNS:
        logger.info(f"Reached MAX_TOOL_TURNS ({MAX_TOOL_TURNS}); finishing agent loop.")
        state["tool_calls"] = None
        return state

    response = await llm.chat_with_tools(
        state["agent_messages"],
        tools=OPENAI_TOOLS,
        llm_config=state.get("llm_config"),
    )

    message = response.choices[0].message if response.choices else None
    tool_calls = []
    assistant_tool_calls_payload = []

    if message and message.tool_calls:
        for tc in message.tool_calls:
            try:
                parsed_args = json.loads(tc.function.arguments) if tc.function.arguments else {}
            except json.JSONDecodeError:
                parsed_args = {}
            tool_calls.append({
                "id": tc.id,
                "name": tc.function.name,
                "args": parsed_args,
            })
            assistant_tool_calls_payload.append({
                "id": tc.id,
                "type": "function",
                "function": {
                    "name": tc.function.name,
                    "arguments": tc.function.arguments or "{}",
                },
            })

    if tool_calls:
        logger.info(f"LLM requested tools: {[(t['name'], t['args']) for t in tool_calls]}")
        # Record assistant message with tool_calls for proper OpenAI multi-turn state
        state["agent_messages"].append({
            "role": "assistant",
            "content": message.content or "",
            "tool_calls": assistant_tool_calls_payload,
        })
        state["tool_calls"] = tool_calls
    else:
        state["generation"] = message.content if message else ""
        state["tool_calls"] = None

    return state


async def tool_executor_node(state: AgentState) -> AgentState:
    """Executes all requested tools and appends OpenAI tool-result messages."""
    logger.info("--- Tool Executor ---")

    calls = state.get("tool_calls") or []
    book_id = state["book_id"]
    user_id = state["user_id"]
    graph_client = _get_graph_client()
    llm_client = _get_llm_client()
    data_client = _get_data_layer_client()

    existing_docs = list(state.get("retrieved_docs") or [])
    seen_doc_ids = {
        d.get("metadata", {}).get("id")
        for d in existing_docs
        if d.get("metadata", {}).get("id")
    }
    outputs = []

    def add_doc(doc: dict):
        doc_id = doc.get("metadata", {}).get("id")
        if doc_id and doc_id in seen_doc_ids:
            return
        if doc_id:
            seen_doc_ids.add(doc_id)
        existing_docs.append(doc)

    for call in calls:
        tc_id = call.get("id", "")
        name = call["name"]
        args = call.get("args") or {}
        result = "Error: Tool not found"

        try:
            if name == "get_book_toc":
                resp = await graph_client.get_book_toc(book_id)
                if resp.toc_json:
                    toc_data = json.loads(resp.toc_json)
                    lines = ["Table of Contents:"]
                    for item in toc_data:
                        level = item.get("level", 1)
                        indent = "  " * max(0, level - 1)
                        title = item.get("title", "Untitled")
                        if "chunk_count" in item:
                            lines.append(
                                f"{indent}- {title} [chunks {item['chunk_start']}–{item['chunk_end']}, {item['chunk_count']} chunks]"
                            )
                        else:
                            lines.append(f"{indent}- {title}")
                    result = "\n".join(lines)
                else:
                    result = "No Table of Contents found."
                add_doc({"content": result, "metadata": {"id": "toc", "source": "TOC", "type": "structure"}})

            elif name == "get_chapter_summaries":
                resp = await graph_client.get_chapter_summaries(book_id)
                if resp.summaries:
                    parts = ["Chapter Summaries:"]
                    for s in resp.summaries:
                        parts.append(f"## {s.chapter_name}\n{s.summary_text}")
                    result = "\n\n".join(parts)
                else:
                    result = "No pre-computed chapter summaries available. Use get_chapter_chunks(chapter_name) instead."

            elif name == "get_chapter_chunks":
                chapter_name = args.get("chapter_name", "")
                offset = int(args.get("offset", 0) or 0)
                limit = int(args.get("limit", 8) or 8)
                resp = await graph_client.get_chapter_chunks(
                    book_id=book_id,
                    user_id=user_id,
                    chapter_name=chapter_name,
                    offset=offset,
                    limit=limit,
                )
                if not resp.nodes:
                    result = f"No chunks found matching chapter '{chapter_name}'. Try calling get_book_toc to see exact chapter titles."
                else:
                    header = (
                        f"Chapter '{resp.matched_chapter_name}' "
                        f"(chapter chunk range: {resp.start_chunk_id}–{resp.end_chunk_id}, "
                        f"total {resp.total_chunks} chunks; showing offset {offset}..{offset + len(resp.nodes) - 1}):"
                    )
                    lines = [header]
                    for node in resp.nodes:
                        line, doc = _format_chunk_line(node)
                        lines.append(line)
                        add_doc(doc)
                    result = "\n\n".join(lines)

            elif name == "get_chunks_by_range":
                start_id = int(args.get("start_chunk_id", 0))
                end_id = int(args.get("end_chunk_id", start_id))
                resp = await graph_client.get_chunks_by_range(
                    book_id=book_id,
                    user_id=user_id,
                    start_chunk_id=start_id,
                    end_chunk_id=end_id,
                )
                if not resp.nodes:
                    result = f"No chunks found in range {start_id}..{end_id} (total book chunks: {resp.total_book_chunks})."
                else:
                    lines = [f"Chunks {start_id}–{end_id} (book has {resp.total_book_chunks} total chunks):"]
                    for node in resp.nodes:
                        line, doc = _format_chunk_line(node)
                        lines.append(line)
                        add_doc(doc)
                    result = "\n\n".join(lines)

            elif name == "search_book_content":
                query = args.get("query") or state["user_query"]
                chapter_name = args.get("chapter_name") or ""
                top_k = min(12, max(1, int(args.get("top_k", 5) or 5)))
                max_chunk_id = 0
                if args.get("spoiler_free"):
                    max_chunk_id = await _resolve_current_chunk_id(graph_client, state)

                embedding = await llm_client.get_embedding(query)
                resp = await graph_client.search(
                    book_id=book_id,
                    user_id=user_id,
                    query_vector=embedding,
                    top_k=top_k,
                    chapter_name=chapter_name,
                    max_chunk_id=max_chunk_id,
                    query_text=query,
                )
                lines = []
                for node in resp.nodes:
                    line, doc = _format_chunk_line(node)
                    lines.append(line)
                    add_doc(doc)
                result = "\n\n".join(lines) if lines else "No matching passages found."

            elif name == "search_exact_text":
                query = args.get("query") or state["user_query"]
                chapter_name = args.get("chapter_name") or ""
                top_k = min(12, max(1, int(args.get("top_k", 5) or 5)))
                max_chunk_id = 0
                if args.get("spoiler_free"):
                    max_chunk_id = await _resolve_current_chunk_id(graph_client, state)

                resp = await graph_client.search_exact_text(
                    book_id=book_id,
                    user_id=user_id,
                    query_text=query,
                    top_k=top_k,
                    chapter_name=chapter_name,
                    max_chunk_id=max_chunk_id,
                )
                lines = []
                for node in resp.nodes:
                    line, doc = _format_chunk_line(node)
                    lines.append(line)
                    add_doc(doc)
                result = "\n\n".join(lines) if lines else f"No exact matches found for '{query}'."

            elif name == "get_current_reading_passage":
                rp = state.get("reading_progress") or {}
                cfi = rp.get("current_cfi") or ""
                pct = int(rp.get("progress_percent") or 0)
                window = min(8, max(0, int(args.get("window", 3) or 3)))
                resp = await graph_client.get_passage_by_progress(
                    book_id=book_id,
                    user_id=user_id,
                    current_cfi=cfi,
                    progress_percent=pct,
                    window=window,
                )
                if not resp.nodes:
                    result = "Could not locate current reading passage."
                else:
                    lines = [
                        f"Current reading position is around Chunk {resp.matched_chunk_id} "
                        f"(of {resp.total_book_chunks} total chunks, progress {pct}%):"
                    ]
                    for node in resp.nodes:
                        line, doc = _format_chunk_line(node)
                        lines.append(line)
                        add_doc(doc)
                    result = "\n\n".join(lines)

            elif name == "get_user_annotations":
                ann_type = args.get("type") or None
                ch_filter = (args.get("chapter_title") or "").strip().lower()
                anns = await data_client.list_annotations(book_id, user_id, annotation_type=ann_type)
                if ch_filter:
                    anns = [a for a in anns if ch_filter in (a.chapter_title or "").lower()]
                if not anns:
                    result = "No annotations or highlights found for this book."
                else:
                    lines = [f"User Annotations ({len(anns)}):"]
                    for a in anns:
                        ch = f" [{a.chapter_title}]" if a.chapter_title else ""
                        note_part = f" | Note: {a.note}" if a.note else ""
                        lines.append(f"- ({a.type}/{a.color}){ch}: \"{a.text}\"{note_part}")
                    result = "\n".join(lines)
                    add_doc({"content": result, "metadata": {"id": "user_annotations", "source": "annotations"}})

            elif name == "get_user_notes":
                notes = await data_client.list_notes(book_id, user_id)
                if not notes:
                    result = "No standalone notes found for this book."
                else:
                    lines = [f"User Notes ({len(notes)}):"]
                    for n in notes:
                        lines.append(f"## {n.title}\n{n.content}")
                    result = "\n\n".join(lines)
                    add_doc({"content": result, "metadata": {"id": "user_notes", "source": "notes"}})

            elif name == "create_note":
                title = (args.get("title") or "Reading Note").strip()
                content = (args.get("content") or "").strip()
                if not content:
                    result = "Error: note content cannot be empty."
                else:
                    created = await data_client.create_note(book_id, user_id, title, content)
                    if created:
                        result = f"Saved note '{created.title}' (id: {created.id})."
                    else:
                        result = "Failed to save note."

            elif name == "list_user_books":
                books = await data_client.list_books(user_id)
                if not books:
                    result = "No books found in user's library."
                else:
                    lines = [f"User Library ({len(books)} books):"]
                    for b in books:
                        current = " (currently reading)" if b.id == book_id else ""
                        lines.append(f"- {b.title} by {b.author} ({b.file_type}){current}")
                    result = "\n".join(lines)

        except Exception as e:
            logger.error(f"Tool '{name}' failed: {e}", exc_info=True)
            result = f"Error executing {name}: {str(e)}"

        outputs.append({"name": name, "content": result})
        state["agent_messages"].append({
            "role": "tool",
            "tool_call_id": tc_id,
            "content": result,
        })

    state["tool_outputs"] = outputs
    state["tool_calls"] = None
    state["retrieved_docs"] = existing_docs
    state["tool_turns"] = state.get("tool_turns", 0) + 1
    return state


def should_continue(state: AgentState) -> str:
    """Route to tool_executor if tool calls were requested and under MAX_TOOL_TURNS."""
    if state.get("tool_calls") and state.get("tool_turns", 0) < MAX_TOOL_TURNS:
        return "tool_executor"
    return "__END__"
