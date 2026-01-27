import logging
import json
import os
from typing import List, Dict, Any, Optional

import gnoril_pb2
import gnoril_pb2_grpc
from grpc_utils import create_grpc_channel

logger = logging.getLogger(__name__)

# --- Tool Definitions ---

tools_schema = [
    {
        "name": "search_book_content",
        "description": "Search the book's text for specific information about concepts, events, characters, or details.",
        "parameters": {
            "type": "OBJECT",
            "properties": {
                "query": {
                    "type": "STRING",
                    "description": "The search query."
                }
            },
            "required": ["query"]
        }
    },
    {
        "name": "get_book_toc",
        "description": "Get the Table of Contents (TOC) of the book to understand its structure or list of chapters.",
        "parameters": {
            "type": "OBJECT",
            "properties": {},
            "required": []
        }
    },
    {
        "name": "get_chapter_summaries",
        "description": "Get summaries of the chapters in the book. Useful for broad overviews or finding where events happen.",
        "parameters": {
            "type": "OBJECT",
            "properties": {},
            "required": []
        }
    }
]

# --- Tool Implementations ---

async def get_book_toc(book_id: str) -> str:
    """Fetch Table of Contents."""
    logger.info(f"Tool execution: get_book_toc for {book_id}")
    retrieval_layer_addr = os.environ.get("RETRIEVAL_LAYER_ADDR", "retrieval-layer:50053")
    
    try:
        channel = create_grpc_channel(retrieval_layer_addr, insecure=True)
        client = gnoril_pb2_grpc.GraphSearchServiceStub(channel)
        resp = await client.GetBookTOC(gnoril_pb2.GetBookTOCRequest(id=book_id))
        
        if resp.toc_json:
            toc_data = json.loads(resp.toc_json)
            toc_text = "Table of Contents:\n"
            for item in toc_data:
                level = item.get("level", 1)
                indent = "  " * (level - 1)
                title = item.get("title", "Untitled")
                toc_text += f"{indent}- {title}\n"
            return toc_text
        return "No Table of Contents found."
    except Exception as e:
        logger.error(f"Tool failed: get_book_toc: {e}")
        return f"Error retrieving TOC: {str(e)}"

async def get_chapter_summaries(book_id: str) -> str:
    """Fetch Chapter Summaries."""
    logger.info(f"Tool execution: get_chapter_summaries for {book_id}")
    retrieval_layer_addr = os.environ.get("RETRIEVAL_LAYER_ADDR", "retrieval-layer:50053")
    
    try:
        channel = create_grpc_channel(retrieval_layer_addr, insecure=True)
        client = gnoril_pb2_grpc.GraphSearchServiceStub(channel)
        resp = await client.GetChapterSummaries(gnoril_pb2.GetChapterSummariesRequest(book_id=book_id))
        
        if resp.summaries:
            summary_text = "Chapter Summaries:\n\n"
            for summary in resp.summaries:
                summary_text += f"## {summary.chapter_name}\n"
                summary_text += f"{summary.summary_text}\n"
                if summary.key_characters:
                    summary_text += f"Key Characters: {', '.join(summary.key_characters)}\n"
                if summary.key_events:
                    summary_text += f"Key Events: {', '.join(summary.key_events)}\n"
                summary_text += "\n"
            return summary_text
        return "No chapter summaries found."
    except Exception as e:
        logger.error(f"Tool failed: get_chapter_summaries: {e}")
        return f"Error retrieving summaries: {str(e)}"

# Vector search requires dependencies (LLM for embedding, GraphClient), 
# so we might implement it here or keep it adjacent. 
# For simplicity, we'll keep the implementation logic here but it needs the `orchestration_layer` context 
# or we pass the necessary clients.
# Actually, the `tool_executor` in `nodes.py` can handle the dispatch, 
# calling methods on a helper class or just importing them.
