from typing import TypedDict, List, Optional, Any, Dict


class Document(TypedDict):
    content: str
    metadata: Dict[str, Any]


class AgentState(TypedDict, total=False):
    # Inputs
    user_query: str
    chat_history: List[Dict[str, str]]
    book_id: str
    user_id: str
    reading_progress: Optional[Dict[str, Any]]
    llm_config: Optional[Dict[str, Any]]

    # Internal multi-turn state
    classification: Optional[str]
    agent_messages: List[Dict[str, Any]]
    tool_turns: int
    retrieved_docs: List[Document]
    generation: Optional[str]
    steps: List[str]
    tool_calls: Optional[List[Any]]
    tool_outputs: Optional[List[Dict[str, Any]]]
