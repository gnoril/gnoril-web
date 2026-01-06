
import json
import time
import numpy as np
import networkx as nx
from flashrank import Ranker, RerankRequest
from cerebras.cloud.sdk import Cerebras
from sklearn.metrics.pairwise import cosine_similarity
from . import config
from .data import data_manager

from .key_manager import KeyManager

import threading

class RagEngine:
    def __init__(self):
        self.flash_ranker = None
        self.key_manager = None
        self._initializing = False
        self._initialized = False
        self._init_lock = threading.Lock()
        self.app = None
        
    def initialize(self):
        """Initializes heavy components."""
        import sys
        print(f"[INIT] initialize() called from thread {threading.current_thread().name}", file=sys.stderr, flush=True)
        
        # Check if already initialized (fast path)
        if self._initialized:
            print("[INIT] Already initialized, returning early", file=sys.stderr, flush=True)
            return
        
        print("[INIT] Acquiring lock to check initialization status", file=sys.stderr, flush=True)
        # Acquire lock to check/start initialization
        with self._init_lock:
            print(f"[INIT] Inside lock: _initialized={self._initialized}, _initializing={self._initializing}", file=sys.stderr, flush=True)
            if self._initialized:
                print("[INIT] Another thread finished while we waited, returning", file=sys.stderr, flush=True)
                return  # Another thread finished while we waited
            
            if self._initializing:
                # Another thread is initializing, we'll wait outside the lock
                print("[INIT] Another thread is initializing, will wait", file=sys.stderr, flush=True)
                should_wait = True
            else:
                # We'll do the initialization
                print("[INIT] We will do the initialization", file=sys.stderr, flush=True)
                self._initializing = True
                should_wait = False
        
        if should_wait:
            # Wait for the other thread to finish (outside the lock!)
            print("[INIT] Waiting for other thread to finish initialization", file=sys.stderr, flush=True)
            wait_count = 0
            while not self._initialized:
                # Check if other thread failed/stopped
                with self._init_lock:
                    if not self._initializing and not self._initialized:
                        print("[INIT] Other thread stopped initialization without success. Retrying.", file=sys.stderr, flush=True)
                        # Take over initialization
                        self._initializing = True
                        should_wait = False
                        break

                time.sleep(0.1)
                wait_count += 1
                if wait_count % 10 == 0:
                    print(f"[INIT] Still waiting... ({wait_count * 0.1}s)", file=sys.stderr, flush=True)
            
            if should_wait:
                print("[INIT] Other thread finished, returning", file=sys.stderr, flush=True)
                return
        
        # We're doing the initialization
        print("[INIT] Starting initialization process", file=sys.stderr, flush=True)
        try:
            # Load Data if not loaded
            print(f"[INIT] Checking triple_embeddings: {data_manager.triple_embeddings is None}", file=sys.stderr, flush=True)
            if data_manager.triple_embeddings is None:
                print("[INIT] Loading resources and model", file=sys.stderr, flush=True)
                data_manager.load_resources()
                print("[INIT] Resources loaded, loading model", file=sys.stderr, flush=True)
                data_manager.load_model()
                print("[INIT] Model loaded", file=sys.stderr, flush=True)
            else:
                print("[INIT] Resources already loaded, skipping", file=sys.stderr, flush=True)
            
            # Initialize FlashRank (Optional, used inside tools now or we can pass it)
            # The tools module accesses data_manager directly. 
            if not self.flash_ranker:
                print(f"[INIT] Loading FlashRank Model: {config.RERANK_MODEL_NAME}", file=sys.stderr, flush=True)
                self.flash_ranker = Ranker(model_name=config.RERANK_MODEL_NAME, cache_dir=config.CACHE_DIR)
                print("[INIT] FlashRank loaded", file=sys.stderr, flush=True)
            else:
                print("[INIT] FlashRank already loaded", file=sys.stderr, flush=True)
            
            # Initialize Key Manager
            if not self.key_manager:
                print("[INIT] Initializing Key Manager", file=sys.stderr, flush=True)
                self.key_manager = KeyManager(config.CEREBRAS_API_KEYS)
                if not self.key_manager.has_keys:
                    print("[INIT] Warning: No CEREBRAS_API_KEYS provided. LLM generation calls will fail.", file=sys.stderr, flush=True)
                else:
                    print("[INIT] Key Manager initialized with keys", file=sys.stderr, flush=True)
            else:
                print("[INIT] Key Manager already initialized", file=sys.stderr, flush=True)
            
            # Initialize LangGraph App
            print("[INIT] Initializing LangGraph Workflow", file=sys.stderr, flush=True)
            from .workflow import create_workflow_app
            self.app = create_workflow_app()
            print("[INIT] LangGraph Workflow initialized", file=sys.stderr, flush=True)

            print("[INIT] Setting _initialized=True", file=sys.stderr, flush=True)
            with self._init_lock:
                self._initialized = True
                self._initializing = False
            print("[INIT] Initialization complete!", file=sys.stderr, flush=True)
        except Exception as e:
            print(f"[INIT] ERROR during initialization: {e}", file=sys.stderr, flush=True)
            import traceback
            traceback.print_exc(file=sys.stderr)
            with self._init_lock:
                self._initializing = False
            raise

    def retrieve(self, query, top_k=5):
        """
        Legacy/Backward capability stub. 
        Since we moved to graph, 'retrieve' as a distinct public step is less relevant 
        if we want the graph to handle everything, BUT main.py likely calls this.
        If we want to support the old interface, we can run the graph up to retrieval?
        Or we just return empty or call the hybrid tool directly.
        Let's just return [] to force usage of generate_answer which uses the graph, 
        or better, let's keep it functional by calling the hybrid tool directly as a fallback
        so we don't break simple retrieval endpoints if they exist.
        """
        # Return a simple hybrid search result for separate retrieval endpoints
        from .tools import hybrid_search_vector_bm25
        return hybrid_search_vector_bm25(query, top_k=top_k)

    def generate_answer(self, query, retrieved_passages=None, user_context=None):
        import sys
        from langchain_core.messages import HumanMessage, AIMessage

        print(f"[GENERATE] Starting generate_answer (Graph Flow) for query: '{query}'", file=sys.stderr, flush=True)
        
        # Ensure initialized
        if not self._initialized:
             self.initialize()
        
        # Construct input state
        inputs = {
            "messages": [HumanMessage(content=query)],
            "original_query": query
        }
        
        # Run graph
        try:
            print("[GENERATE] Invoking LangGraph app...", file=sys.stderr, flush=True)
            final_state = self.app.invoke(inputs)
            
            # Extract final message
            messages = final_state['messages']
            last_msg = messages[-1]
            
            if isinstance(last_msg, AIMessage):
                return last_msg.content
            else:
                return str(last_msg.content)
                
        except Exception as e:
            print(f"[GENERATE] Error executing graph: {e}", file=sys.stderr, flush=True)
            import traceback
            traceback.print_exc(file=sys.stderr)
            return f"Error processing request: {str(e)}"

rag_engine = RagEngine()
