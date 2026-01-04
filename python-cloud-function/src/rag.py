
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
            
            # Initialize FlashRank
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

    def _normalize_scores(self, scores):
        """Normalizes a dictionary of {id: score} to [0,1]."""
        if not scores:
            return {}
        min_s = min(scores.values())
        max_s = max(scores.values())
        if max_s == min_s:
            return {k: 1.0 for k in scores}
        return {k: (v - min_s) / (max_s - min_s) for k, v in scores.items()}

    def retrieve(self, query, top_k=5):
        import sys
        print(f"[RETRIEVE] Starting retrieve for query: '{query}'", file=sys.stderr, flush=True)
        timings = {}
        total_start = time.time()
        
        # Ensure initialized (will wait if initialization is in progress)
        print(f"[RETRIEVE] Checking initialization status: _initialized={self._initialized}", file=sys.stderr, flush=True)
        if not self._initialized:
            print("[RETRIEVE] Not initialized, calling initialize()", file=sys.stderr, flush=True)
            self.initialize()
            print("[RETRIEVE] Initialize() returned", file=sys.stderr, flush=True)
        else:
            print("[RETRIEVE] Already initialized, proceeding", file=sys.stderr, flush=True)

        # Step 1: Recall
        # A. Dense Vector Search
        t0 = time.time()
        query_vec = data_manager.model.encode(query, convert_to_numpy=True)
        
        vector_scores = {}
        if data_manager.passage_embeddings is not None and len(data_manager.passage_embeddings) > 0:
            sim_p = cosine_similarity([query_vec], data_manager.passage_embeddings)[0]
            # Top 100
            top_indices = np.argsort(sim_p)[::-1][:100]
            vector_scores = {f"passage_{i}": float(sim_p[i]) for i in top_indices}
        timings['Vector Search'] = time.time() - t0

        # B. BM25 Search
        t0 = time.time()
        bm25_scores = {}
        if data_manager.bm25:
            bm25_raw = data_manager.bm25.get_scores(query.lower().split())
            top_indices = np.argsort(bm25_raw)[::-1][:100]
            bm25_scores = {f"passage_{i}": float(bm25_raw[i]) for i in top_indices if bm25_raw[i] > 0}
        timings['BM25 Search'] = time.time() - t0

        # Step 2: HippoRAG (Graph)
        t0 = time.time()
        graph_scores = {}
        if data_manager.triple_embeddings is not None and len(data_manager.triple_embeddings) > 0:
             sim_t = cosine_similarity([query_vec], data_manager.triple_embeddings)[0]
             t_top = np.argsort(sim_t)[::-1][:20]
             
             candidate_triples = [data_manager.triple_metadata[i]['text'] for i in t_top]
             
             # LLM Filtering of Facts
             filtered_facts = candidate_triples # Default fallback
             client = self.key_manager.get_client()
             if client:
                 try:
                     completion = client.chat.completions.create(
                        model=config.LLM_MODEL_NAME,
                        messages=[{"role": "user", "content": f"Query: {query}\nFacts: {json.dumps(candidate_triples)}\nJSON: {{\"relevant\": []}}"}],
                        response_format={"type": "json_object"}
                     )
                     res_content = completion.choices[0].message.content
                     filtered_facts = json.loads(res_content).get("relevant", [])
                 except Exception as e:
                     print(f"LLM Filter Error: {e}")
             
             # PageRank
             personalization = {}
             for i in t_top:
                 meta = data_manager.triple_metadata[i]
                 if meta['text'] in filtered_facts:
                     if meta['subj'] in data_manager.graph: personalization[meta['subj']] = float(sim_t[i])
                     if meta['obj'] in data_manager.graph: personalization[meta['obj']] = float(sim_t[i])
            
             if personalization:
                 ppr = nx.pagerank(data_manager.graph, alpha=0.5, personalization=personalization)
                 graph_scores = {n: s for n, s in ppr.items() if data_manager.graph.nodes[n].get('type') == 'passage'}
        
        timings['Graph Logic'] = time.time() - t0

        # Step 3: Fusion
        t0 = time.time()
        nv = self._normalize_scores(vector_scores)
        nb = self._normalize_scores(bm25_scores)
        ng = self._normalize_scores(graph_scores)

        candidates = []
        all_pids = set(nv.keys()) | set(nb.keys()) | set(ng.keys())
        
        for pid in all_pids:
            try:
                idx = int(pid.split('_')[1])
                if idx < len(data_manager.passages):
                     candidates.append({
                        "id": pid,
                        "text": data_manager.passages[idx],
                        "fusion_score": nv.get(pid, 0) + nb.get(pid, 0) + ng.get(pid, 0)
                     })
            except (ValueError, IndexError):
                continue

        candidates.sort(key=lambda x: x['fusion_score'], reverse=True)
        top_candidates = candidates[:50]
        timings['Fusion'] = time.time() - t0

        # Step 4: Rerank
        t0 = time.time()
        final_results = top_candidates
        if self.flash_ranker and top_candidates:
             rerank_req = RerankRequest(query=query, passages=top_candidates)
             final_results = self.flash_ranker.rerank(rerank_req)

        # Sanitize results (convert numpy types to python types for JSON serialization)
        for res in final_results:
            if 'score' in res and isinstance(res['score'], (np.floating, float)):
                res['score'] = float(res['score'])
            # Also handle potentially other fields or recursive structures if needed, 
            # but 'score' is the main culprit from flashrank.
            
        timings['Rerank'] = time.time() - t0
        
        print("Detailed Timings:", timings)
        return final_results[:top_k]

    def generate_answer(self, query, retrieved_passages, user_context=None):
        import sys
        print(f"[GENERATE] Starting generate_answer for query: '{query}'", file=sys.stderr, flush=True)
        print(f"[GENERATE] Retrieved {len(retrieved_passages)} passages", file=sys.stderr, flush=True)
        print(f"[GENERATE] User context: {user_context}", file=sys.stderr, flush=True)
        
        print("[GENERATE] Getting LLM client", file=sys.stderr, flush=True)
        client = self.key_manager.get_client()
        if not client:
            print("[GENERATE] ERROR: LLM Client not initialized", file=sys.stderr, flush=True)
            return "LLM Client not initialized."
        print("[GENERATE] LLM client obtained", file=sys.stderr, flush=True)

        context_text = "\n\n".join([f"Source {i+1}:\n{p['text']}" for i, p in enumerate(retrieved_passages)])
        
        # Inject user context if provided (e.g. current chapter, highlights)
        extra_context = ""
        if user_context:
            extra_context = f"\nUser Context:\n{user_context}\n"

        system_prompt = """You are an engaging AI assistant for "The Wonderful Wizard of Oz".
Greet the user warmly and invite them to explore the book. 
Use the provided context to answer questions accurately.
If the answer isn't in the context, politely say you don't know based on the current data.
Always cite your sources (e.g., Source 1)."""

        user_prompt = f"""CONTEXT:
{context_text}
{extra_context}

QUESTION:
{query}

ANSWER:"""

        try:
            completion = client.chat.completions.create(
                model=config.LLM_MODEL_NAME,
                messages=[
                    {"role": "system", "content": system_prompt},
                    {"role": "user", "content": user_prompt}
                ],
                temperature=0.3,
                max_tokens=500
            )
            return completion.choices[0].message.content
        except Exception as e:
            return f"Error generating answer: {e}"

rag_engine = RagEngine()
