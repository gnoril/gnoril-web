import json
import numpy as np
import networkx as nx
from typing import List, Dict, Any
from sklearn.metrics.pairwise import cosine_similarity
from . import config
from .data import data_manager
from .key_manager import KeyManager

# Initialize Key Manager
key_manager = KeyManager(config.CEREBRAS_API_KEYS)

def search_chapter_summaries(query: str) -> str:
    """
    Tools that looks up chapter summaries. Use this for high-level questions about the plot or story.
    """
    try:
        # Load summaries lazily or ensure they are loaded
        # Ideally data_manager should hold this if we want to preload, but for now we read file
        # config.CHAPTER_SUMMARIES_FILE doesn't exist in config yet, we need to add it or use hardcoded path
        summaries_path = os.path.join(config.DATA_DIR, "chapter_summaries.json")
        if not os.path.exists(summaries_path):
             return "Chapter summaries file not found."

        with open(summaries_path, 'r') as f:
            summaries = json.load(f)
        
        # Simple keyword search 
        scores = []
        q_tokens = query.lower().split()
        
        results = []
        for chapter_id, data in summaries.items():
            text = f"{data['title']} {data['summary']}".lower()
            score = 0
            for t in q_tokens:
                if t in text:
                    score += 1
            if score > 0:
                results.append((score, data))
        
        results.sort(key=lambda x: x[0], reverse=True)
        top_results = results[:3]
        
        if not top_results:
             return "No relevant chapter summaries found."

        response = "Relevant Chapter Summaries:\n"
        for _, data in top_results:
            response += f"- Chapter {data['title']}: {data['summary']}\n"
            
        return response

    except Exception as e:
        return f"Error reading summaries: {str(e)}"

def reciprocal_rank_fusion(results_list: List[Dict[str, float]], k=60):
    """
    fused_score = sum(1 / (k + rank))
    results_list: dict where key is doc_id, value is score (we need rank)
    """
    fused_scores = {}
    
    # We have multiple dicts of {doc_id: score}
    # We need to sort each to get rank
    
    for system_results in results_list:
        if not system_results: continue
        # Sort by score desc
        sorted_items = sorted(system_results.items(), key=lambda x: x[1], reverse=True)
        for rank, (doc_id, _) in enumerate(sorted_items):
            if doc_id not in fused_scores:
                fused_scores[doc_id] = 0.0
            fused_scores[doc_id] += 1.0 / (k + rank + 1)
            
    return fused_scores

def hybrid_search_vector_bm25(query: str, top_k=20) -> List[Dict]:
    """
    Performs Hybrid Search (Vector + BM25) with Reciprocal Rank Fusion.
    Returns a list of dicts with 'id', 'text', 'score'.
    """
    # 1. Vector Search
    vector_scores = {}
    if data_manager.passage_embeddings is not None and len(data_manager.passage_embeddings) > 0:
        query_vec = data_manager.model.encode(query, convert_to_numpy=True)
        sim_p = cosine_similarity([query_vec], data_manager.passage_embeddings)[0]
        # Top 100 for fusion
        top_indices = np.argsort(sim_p)[::-1][:100]
        vector_scores = {f"passage_{i}": float(sim_p[i]) for i in top_indices}

    # 2. BM25 Search
    bm25_scores = {}
    if data_manager.bm25:
        bm25_raw = data_manager.bm25.get_scores(query.lower().split())
        top_indices = np.argsort(bm25_raw)[::-1][:100]
        bm25_scores = {f"passage_{i}": float(bm25_raw[i]) for i in top_indices if bm25_raw[i] > 0}

    # 3. RRF Fusion
    fused_scores_map = reciprocal_rank_fusion([vector_scores, bm25_scores])
    
    # 4. Format Results
    candidates = []
    for pid, score in fused_scores_map.items():
        try:
            idx = int(pid.split('_')[1])
            if idx < len(data_manager.passages):
                 candidates.append({
                    "id": pid,
                    "text": data_manager.passages[idx],
                    "score": score,
                    "source": "hybrid"
                 })
        except (ValueError, IndexError):
            continue

    candidates.sort(key=lambda x: x['score'], reverse=True)
    return candidates[:top_k]

def graph_search_hipporag(query: str, top_k=20) -> List[Dict]:
    """
    Performs Graph Search (HippoRAG) using PageRank on the knowledge graph.
    """
    graph_scores = {}
    if data_manager.triple_embeddings is not None and len(data_manager.triple_embeddings) > 0:
         query_vec = data_manager.model.encode(query, convert_to_numpy=True)
         sim_t = cosine_similarity([query_vec], data_manager.triple_embeddings)[0]
         t_top = np.argsort(sim_t)[::-1][:20]
         
         candidate_triples = [data_manager.triple_metadata[i]['text'] for i in t_top]
         
         # LLM Filtering of Facts
         filtered_facts = candidate_triples # Default fallback
         client = key_manager.get_client()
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
                 print(f"LLM Filter Error in Graph Search: {e}")
         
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

    # Format Results
    candidates = []
    for pid, score in graph_scores.items():
        try:
            idx = int(pid.split('_')[1])
            if idx < len(data_manager.passages):
                 candidates.append({
                    "id": pid,
                    "text": data_manager.passages[idx],
                    "score": score,
                    "source": "graph"
                 })
        except (ValueError, IndexError):
            continue

    candidates.sort(key=lambda x: x['score'], reverse=True)
    return candidates[:top_k]
