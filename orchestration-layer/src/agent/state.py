from typing import TypedDict, List, Optional, Any, Dict, Protocol
from dataclasses import dataclass

class Document(TypedDict):
    content: str
    metadata: Dict[str, Any]

class AgentState(TypedDict):
    # Inputs
    user_query: str
    chat_history: List[Dict[str, str]]
    book_id: str
    user_id: str
    
    # Internal
    classification: Optional[str]        # 'toc' or 'search'
    retrieved_docs: List[Document]       # From vector search or TOC
    generation: Optional[str]            # Final answer
    steps: List[str]                     # Trace of what happened
    tool_calls: Optional[List[Any]]
    tool_outputs: Optional[List[Dict[str, Any]]]
    
    # Output Stream (generator to yield tokens)
    # Note: Stream isn't stored in state usually, but generated at the end.
