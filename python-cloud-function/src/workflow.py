
import operator
from typing import Annotated, Sequence, TypedDict, Union, List

from langchain_core.messages import BaseMessage, FunctionMessage, HumanMessage, AIMessage, SystemMessage
from langchain_core.tools import tool
from langgraph.graph import StateGraph, END
from langgraph.prebuilt import ToolNode

from . import config
from . import tools
from .key_manager import KeyManager

# Initialize Key Manager
# Initialize Key Manager
key_manager = KeyManager(config.CEREBRAS_API_KEYS)

import logging
import sys

# Configure logging
logger = logging.getLogger(__name__)
if not logger.handlers:
    handler = logging.StreamHandler(sys.stderr)
    handler.setFormatter(logging.Formatter('%(asctime)s - %(name)s - %(levelname)s - %(message)s'))
    logger.addHandler(handler)
    logger.setLevel(logging.INFO)

# --- Define Tools as LangChain Tools ---

@tool
def search_chapter_summaries(query: str) -> str:
    """Useful for answering broad questions about the plot, story arcs, or specific chapters."""
    return tools.search_chapter_summaries(query)

@tool
def hybrid_search(query: str) -> str:
    """Useful for answering specific questions that require looking up detailed passages from the book text. Uses vector and keyword search."""
    results = tools.hybrid_search_vector_bm25(query)
    # Convert list of dicts to string for LLM consumption
    return "\n\n".join([f"Source (Hybrid): {r['text']}" for r in results[:5]])

@tool
def graph_search(query: str) -> str:
    """Useful for questions involving relationships between characters, complex reasoning, or multi-hop connections."""
    results = tools.graph_search_hipporag(query)
    return "\n\n".join([f"Source (Graph): {r['text']}" for r in results[:5]])

ALL_TOOLS = [search_chapter_summaries, hybrid_search, graph_search]

# --- Define State ---

# --- Define State ---

class AgentState(TypedDict):
    messages: Annotated[List[BaseMessage], operator.add]
    original_query: str  # Explicitly store the query to avoid message list confusion
    # We could add more specific state here if needed, e.g. 'retrieved_docs'

# --- Define Nodes ---

def router_node(state: AgentState):
    # Use explicitly stored query
    query = state.get('original_query', '')
    if not query and state['messages']:
         # Fallback only if missing
         query = state['messages'][0].content
         
    logger.info(f"[ROUTER] Analyzing query: '{query}'")

    client = key_manager.get_client()
    
    # ... rest of router logic remains same ...
    
    system_prompt = """You are a query router for "The Wonderful Wizard of Oz" book assistant.
    
    Analyze the query and select the BEST tool:
    
    **"summary"** - USE THIS FOR:
    - Questions mentioning "chapter" (e.g., "what happens in chapter 5", "tell me about chapter one")
    - Broad plot questions (e.g., "what is the story about", "how does it end")
    - High-level story arc questions (e.g., "what's the main conflict", "summarize the journey")
    - Character introduction questions (e.g., "who is the Scarecrow", "when do we meet the Lion")
    - Questions about story themes or moral lessons
    
    **"graph"** - USE THIS FOR:
    - Relationship questions (e.g., "how is X connected to Y", "who knows whom")
    - Multi-hop reasoning (e.g., "what led to the witch's defeat")
    - Cause-effect chains across events
    
    **"hybrid"** - USE THIS FOR:
    - Specific quotes or exact wording requests
    - Minor factual details (e.g., "what color are the shoes")
    - Questions about specific scenes or dialogues
    
    **"none"** - ONLY for greetings or completely unrelated questions
    
    IMPORTANT: When in doubt between summary and hybrid, prefer "summary" for story/plot questions.
    
    Return JSON: {"tool": "summary" | "graph" | "hybrid" | "none"}
    """
    
    try:
        completion = client.chat.completions.create(
            model=config.LLM_MODEL_NAME,
            messages=[
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": query}
            ],
            response_format={"type": "json_object"}
        )
        import json
        raw_response = completion.choices[0].message.content
        logger.info(f"[ROUTER] Raw LLM response: {raw_response}")
        result = json.loads(raw_response)
        tool_choice = result.get('tool', 'hybrid')
        logger.info(f"[ROUTER] Parsed tool choice: {tool_choice}")
        
        logger.info(f"[ROUTER] Selected tool: {tool_choice}")
        if tool_choice == 'summary':
            return {"next": "search_chapter_summaries", "tool_input": query}
        elif tool_choice == 'graph':
            return {"next": "graph_search", "tool_input": query}
        elif tool_choice == 'hybrid':
            return {"next": "hybrid_search", "tool_input": query}
        else:
            return {"next": "generate", "tool_input": None}
            
    except Exception as e:
        # Fallback
        return {"next": "hybrid_search", "tool_input": query}


def tool_execution_node(state: AgentState, tool_name: str, tool_input: str):
    # Execute the selected tool
    # Use tool_input derived from decision or state
    logger.info(f"[TOOL_EXEC] Running tool '{tool_name}' with input: '{tool_input}'")
    
    if tool_name == 'search_chapter_summaries':
        res = tools.search_chapter_summaries(tool_input)
        name = "search_chapter_summaries"
    elif tool_name == 'graph_search':
        res = "\n\n".join([f"Source (Graph): {r['text']}" for r in tools.graph_search_hipporag(tool_input)])
        name = "graph_search"
    else:
        res = "\n\n".join([f"Source (Hybrid): {r['text']}" for r in tools.hybrid_search_vector_bm25(tool_input)])
        name = "hybrid_search"
    
    from langchain_core.messages import ToolMessage
    import uuid
    tool_call_id = str(uuid.uuid4())
    logger.info(f"[TOOL_EXEC] Tool '{tool_name}' returned result of length {len(res)}")

    return {
        "messages": [
            ToolMessage(content=res, tool_call_id=tool_call_id, name=name)
        ]
    }

def generator_node(state: AgentState):
    messages = state['messages']
    query = state.get('original_query', messages[0].content) # Context for generator
    
    system_prompt = """You are an engaging AI assistant for "The Wonderful Wizard of Oz".
    User Question: {query}
    
    Use the provided contexts (tool outputs) to answer the user's question.
    If the context doesn't have the answer, admit it.
    """
    
    formatted_messages = [{"role": "system", "content": system_prompt.format(query=query)}]
    
    for m in messages:
        if isinstance(m, HumanMessage):
             # Skip original human message in history if we injected it in prompt, 
             # OR keep it. Let's keep it for chat flow, but maybe clarify it's the query.
             formatted_messages.append({"role": "user", "content": m.content})
        elif isinstance(m, AIMessage):
            formatted_messages.append({"role": "assistant", "content": m.content})
        elif isinstance(m, FunctionMessage) or hasattr(m, 'tool_call_id'): # ToolMessage
            formatted_messages.append({"role": "user", "content": f"Context/Tool Output:\n{m.content}"})
            
    logger.info("[GENERATOR] Generating final answer...")
    client = key_manager.get_client()
    completion = client.chat.completions.create(
        model=config.LLM_MODEL_NAME,
        messages=formatted_messages,
        temperature=0.3
    )
    
    return {"messages": [AIMessage(content=completion.choices[0].message.content)]}

# --- Graph Construction ---

def create_workflow_app():
    workflow = StateGraph(AgentState)
    
    workflow.add_node("router", lambda x: x) 
    workflow.add_node("execute_tool", lambda x: x)
    
    def analyze_query(state: AgentState):
        result = router_node(state)
        return {} 
        
    def decide_route(state):
        res = router_node(state)
        return res 
        
    workflow.add_node("generator", generator_node)
    
    # wrapper for tool execution to match node signature
    def run_tool_summary(state): 
        q = state.get('original_query', state['messages'][0].content)
        return tool_execution_node(state, 'search_chapter_summaries', q)

    def run_tool_graph(state):
        q = state.get('original_query', state['messages'][0].content)
        return tool_execution_node(state, 'graph_search', q)

    def run_tool_hybrid(state):
        q = state.get('original_query', state['messages'][0].content)
        return tool_execution_node(state, 'hybrid_search', q)
        
    workflow.add_node("tool_summary", run_tool_summary)
    workflow.add_node("tool_graph", run_tool_graph)
    workflow.add_node("tool_hybrid", run_tool_hybrid)

    # Define routing logic
    def route_logic(state):
        decision = router_node(state) # returns dict with 'next'
        if decision['next'] == 'search_chapter_summaries': return "tool_summary"
        if decision['next'] == 'graph_search': return "tool_graph"
        if decision['next'] == 'hybrid_search': return "tool_hybrid"
        return "generator"

    # Start node that passes through to routing
    workflow.add_node("start", lambda x: {})
    workflow.set_entry_point("start")
    
    workflow.add_conditional_edges(
        "start",
        route_logic,
        {
            "tool_summary": "tool_summary",
            "tool_graph": "tool_graph",
            "tool_hybrid": "tool_hybrid",
            "generator": "generator"
        }
    )
    
    # Tools go to Generator to synthesize answer
    workflow.add_edge("tool_summary", "generator")
    workflow.add_edge("tool_graph", "generator")
    workflow.add_edge("tool_hybrid", "generator")
    
    workflow.add_edge("generator", END)

    app = workflow.compile()
    return app

def rag_workflow(query: str):
    print(f"[WORKFLOW] Received query: {query}", flush=True)
    app = create_workflow_app()
    inputs = {"messages": [HumanMessage(content=query)]}
    result = app.invoke(inputs)
    answer = result["messages"][-1].content
    print(f"[WORKFLOW] Generated answer: {answer}", flush=True)
    return answer
