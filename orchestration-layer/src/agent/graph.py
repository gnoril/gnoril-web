import logging
from typing import Dict, Any, Callable, Optional, List

from .state import AgentState

logger = logging.getLogger(__name__)

NodeFunc = Callable[[AgentState], AgentState]

class StateGraph:
    """A lightweight graph engine for agentic workflows."""
    
    def __init__(self):
        self.nodes: Dict[str, NodeFunc] = {}
        self.edges: Dict[str, str] = {}  # node -> next_node
        self.conditional_edges: Dict[str, Callable[[AgentState], str]] = {} # node -> router_func
        self.entry_point: Optional[str] = None
        self.end_point: str = "__END__"

    def add_node(self, name: str, func: NodeFunc):
        self.nodes[name] = func

    def set_entry_point(self, name: str):
        self.entry_point = name

    def add_edge(self, start: str, end: str):
        self.edges[start] = end

    def add_conditional_edges(self, start: str, router: Callable[[AgentState], str]):
        self.conditional_edges[start] = router

    async def invoke(self, state: AgentState, max_steps: int = 6) -> AgentState:
        """Run the graph until completion."""
        current_node = self.entry_point
        if not current_node:
            raise ValueError("No entry point set")

        steps_trace = []
        
        while current_node != self.end_point:
            if len(steps_trace) >= max_steps:
                logger.warning(f"Agent reached max_steps ({max_steps}), stopping loop.")
                break
            logger.info(f"Executing Agent Node: {current_node}")
            steps_trace.append(current_node)
            
            # Execute node
            node_func = self.nodes.get(current_node)
            if not node_func:
                raise ValueError(f"Node {current_node} not found")
            
            # Update state (merge)
            try:
                # Nodes return a partial state update. We merge it.
                # Ideally node_func should return AgentState or partial.
                # Here we assume it modifies or returns new state.
                # For simplicity in this mini-engine, let's assume it returns full State 
                # or we just rely on mutable dict reference (TypedDict is mutable).
                # To be safer/functional: new_state = func(state)
                new_state = await node_func(state)
                # In python, if node_func modifies state in place, it works. 
                # If it returns new state, we switch.
                if new_state:
                    state = new_state
            except Exception as e:
                logger.error(f"Error in node {current_node}: {e}")
                state["steps"] = steps_trace + [f"Error in {current_node}: {e}"]
                raise e

            # Record step (if not already recorded)
            if "steps" not in state:
                state["steps"] = []
            if steps_trace[-1] not in state["steps"]: # Avoid dupe if node added it
                 state["steps"].append(current_node)

            # Determine next node
            if current_node in self.conditional_edges:
                router = self.conditional_edges[current_node]
                next_node = router(state)
                logger.info(f"Router ({current_node}) -> {next_node}")
                current_node = next_node
            elif current_node in self.edges:
                current_node = self.edges[current_node]
            else:
                # No outgoing edge = End
                current_node = self.end_point
        
        return state
