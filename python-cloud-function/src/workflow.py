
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
key_manager = KeyManager(config.CEREBRAS_API_KEYS)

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

class AgentState(TypedDict):
    messages: Annotated[List[BaseMessage], operator.add]
    # We could add more specific state here if needed, e.g. 'retrieved_docs'

# --- Define Nodes ---

def router_node(state: AgentState):
    """
    Decides which tool to use, or if we can answer directly.
    We'll use a Cerebras Chat Model for this if it supports function calling, 
    otherwise we might need a prompt-based router.
    
    Assuming Cerebras SDK via KeyManager can be wrapped or we use OpenAI client with custom base if needed.
    
    For simplicity and since we want to control the logic ("difficulty"), let's use a prompt-based router 
    if the standard bind_tools isn't fully supported or tested with the specific model yet.
    However, modern 'gpt' models usually support tools. Let's try to simulate tool calling or use a structured prompt.
    """
    
    # Simple prompt-based router for robustness with various models
    messages = state['messages']
    last_message = messages[-1]
    query = last_message.content
    
    client = key_manager.get_client()
    
    # We want to classify the query to pick a tool.
    # 1. Broad plot/summary -> search_chapter_summaries
    # 2. Complex/Relationships -> graph_search
    # 3. Specific details -> hybrid_search
    # 4. General chit-chat -> Answer directly (no tool)
    
    system_prompt = """You are a router. Analyze the user's query about "The Wonderful Wizard of Oz".
    Determine which tool to use:
    - "summary": For broad plot questions, high-level story summaries, or chapter-specific questions.
    - "graph": For complex questions about relationships, connections between entities, or reasoning.
    - "hybrid": For specific factual details, quotes, or simple lookups.
    - "none": If the user is just greeting or asking something unrelated to the book logic (general chit-chat).
    
    Return JSON: {"tool": "summary" | "graph" | "hybrid" | "none", "args": "query_string"}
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
        result = json.loads(completion.choices[0].message.content)
        tool_choice = result.get('tool', 'hybrid')
        
        # We will package this as an AIMessage that *looks* like it made a tool call 
        # so we can manually execute it in the tool node, or we just execute it here and return result.
        # But LangGraph pattern is: Router -> returns State update (e.g. next node name or tool call message).
        
        # Let's map to our LangChain tools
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
    if tool_name == 'search_chapter_summaries':
        res = tools.search_chapter_summaries(tool_input)
        name = "search_chapter_summaries"
    elif tool_name == 'graph_search':
        res = "\n\n".join([f"Source (Graph): {r['text']}" for r in tools.graph_search_hipporag(tool_input)])
        name = "graph_search"
    else:
        res = "\n\n".join([f"Source (Hybrid): {r['text']}" for r in tools.hybrid_search_vector_bm25(tool_input)])
        name = "hybrid_search"
    
    # Return as a FunctionMessage/ToolMessage
    # LangChain expects ToolMessage for tool results
    from langchain_core.messages import ToolMessage
    import uuid
    
    # We fake a tool call ID since we manual routed
    tool_call_id = str(uuid.uuid4())
    
    return {
        "messages": [
            # We insert an AIMessage saying we are calling the tool (optional but good for history)
            # AIMessage(content="", additional_kwargs={"tool_calls": [...]}) 
            # Simplified: just append the ToolMessage result
            ToolMessage(content=res, tool_call_id=tool_call_id, name=name)
        ]
    }

def generator_node(state: AgentState):
    # Generate final answer based on conversation history
    # The history contains User -> (Router/Tool logic hidden or explicit) -> ToolOutput -> AI Answer
    
    messages = state['messages']
    
    # Flatten history to string for the lightweight client usage
    # or construct proper message list for ChatCompletion
    
    # We need to format the ToolMessages into something the model understands if it's not natively tools-aware
    # or just use them as context.
    
    context_msgs = []
    
    # Simple formatting:
    # User: ...
    # Tool Output: ...
    # Assistant: ...
    
    system_prompt = """You are an engaging AI assistant for "The Wonderful Wizard of Oz".
    Use the provided contexts (tool outputs) to answer the user's question.
    If the context doesn't have the answer, admit it.
    """
    
    formatted_messages = [{"role": "system", "content": system_prompt}]
    
    for m in messages:
        if isinstance(m, HumanMessage):
            formatted_messages.append({"role": "user", "content": m.content})
        elif isinstance(m, AIMessage):
            formatted_messages.append({"role": "assistant", "content": m.content})
        elif isinstance(m, FunctionMessage) or hasattr(m, 'tool_call_id'): # ToolMessage
            formatted_messages.append({"role": "user", "content": f"Context/Tool Output:\n{m.content}"})
            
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
    
    # Nodes
    workflow.add_node("router", lambda x: x) # Router logic is in conditional edge
    workflow.add_node("execute_tool", lambda x: x) # Placeholder, we'll actually use custom functions in edge or node
    
    # Let's redefine nodes to be self-contained functions that return state updates
    
    # N1: Router (actually just the entry point, logic in edge)
    # But wait, we need to execute the classification logic.
    # Let's make "analyze_query" a node.
    
    def analyze_query(state: AgentState):
        result = router_node(state)
        # Store decision in state? Or just return?
        # LangGraph nodes return State updates.
        # We can store "decision" in state if we add it to AgentState, or just assume we pass it along 
        # but standard StateGraph passes global state.
        # Let's add 'decision' to State for easier flow, or simply use logic in edge.
        return {} # Just pass through, we'll do logic in conditional edge
        
    # Valid approach:
    # Node: "agent" (decides what to do)
    # Conditional Edge: points to tools or END
    # Node: "tools"
    # Edge: tools -> agent (or END/Generator)
    
    # Let's implement specific nodes for our custom setup
    
    def decide_route(state):
        res = router_node(state)
        return res # Contains 'next', 'tool_input'
        
    workflow.add_node("generator", generator_node)
    
    # wrapper for tool execution to match node signature
    def run_tool_summary(state): 
        # Extract query from last message
        q = state['messages'][-1].content 
        return tool_execution_node(state, 'search_chapter_summaries', q)

    def run_tool_graph(state):
        q = state['messages'][-1].content 
        return tool_execution_node(state, 'graph_search', q)

    def run_tool_hybrid(state):
        q = state['messages'][-1].content 
        return tool_execution_node(state, 'hybrid_search', q)
        
    workflow.add_node("tool_summary", run_tool_summary)
    workflow.add_node("tool_graph", run_tool_graph)
    workflow.add_node("tool_hybrid", run_tool_hybrid)

    workflow.set_entry_point("generator") # WAIT, entry should be classification?
    
    # Correct flow:
    # Start -> Router
    # Router -> (Summary | Graph | Hybrid | Generator/End)
    # Tool -> Generator
    # Generator -> End
    
    # We need a dedicated Router Node that writes to state or we just use conditional edge on Start.
    # Let's use a "router" node that adds a 'routing_decision' to state, OR we assume the conditional edge does the work.
    # LangGraph conditional edges take `state` and return `node_name`.
    
    def route_logic(state):
        decision = router_node(state) # returns dict with 'next'
        if decision['next'] == 'search_chapter_summaries': return "tool_summary"
        if decision['next'] == 'graph_search': return "tool_graph"
        if decision['next'] == 'hybrid_search': return "tool_hybrid"
        return "generator"

    # We need a start node. 
    # Let's just have a dummy start node or use 'router' as start node if it did something.
    # Actually, we can use the 'router_node' function as a node if it returned a message, but it returns a dict.
    # Let's make the router_node just pass. 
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
