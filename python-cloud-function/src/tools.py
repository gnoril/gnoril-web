import json
import os
import numpy as np
import networkx as nx
from typing import List, Dict, Any
from sklearn.metrics.pairwise import cosine_similarity
from . import config
from .data import data_manager
from .key_manager import KeyManager
import logging
import sys

# Configure logging - use stderr to match other modules
logger = logging.getLogger(__name__)
if not logger.handlers:
    handler = logging.StreamHandler(sys.stderr)
    handler.setFormatter(logging.Formatter('%(asctime)s - %(name)s - %(levelname)s - %(message)s'))
    logger.addHandler(handler)
    logger.setLevel(logging.INFO)

# Initialize Key Manager
key_manager = KeyManager(config.CEREBRAS_API_KEYS)

def search_chapter_summaries(query: str) -> str:
    """
    Tool that looks up chapter summaries. Use this for high-level questions about the plot or story.
    Enhanced with better keyword matching, stopword filtering, and Roman numeral support.
    """
    logger.info(f"[TOOL] search_chapter_summaries called with query='{query}'")
    
    # Stopwords to ignore in scoring
    STOPWORDS = {
        'the', 'a', 'an', 'is', 'are', 'was', 'were', 'in', 'on', 'at', 'to', 'for',
        'of', 'and', 'or', 'but', 'with', 'about', 'what', 'who', 'how', 'when',
        'where', 'why', 'which', 'that', 'this', 'it', 'be', 'been', 'being',
        'have', 'has', 'had', 'do', 'does', 'did', 'can', 'could', 'would', 'should',
        'may', 'might', 'must', 'will', 'shall', 'me', 'you', 'he', 'she', 'they',
        'we', 'my', 'your', 'his', 'her', 'its', 'our', 'their', 'tell', 'give'
    }
    
    # Roman numeral to Arabic number mapping
    ROMAN_TO_NUM = {
        'i': '1', 'ii': '2', 'iii': '3', 'iv': '4', 'v': '5',
        'vi': '6', 'vii': '7', 'viii': '8', 'ix': '9', 'x': '10',
        'xi': '11', 'xii': '12', 'xiii': '13', 'xiv': '14', 'xv': '15',
        'xvi': '16', 'xvii': '17', 'xviii': '18', 'xix': '19', 'xx': '20',
        'xxi': '21', 'xxii': '22', 'xxiii': '23', 'xxiv': '24', 'xxv': '25',
        'xxvi': '26', 'xxvii': '27', 'xxviii': '28', 'xxix': '29'
    }
    
    # High-value keywords that indicate summary search intent
    BOOST_KEYWORDS = {
        'chapter': 3, 'summary': 3, 'plot': 2, 'story': 2, 'happen': 2,
        'happens': 2, 'happened': 2, 'overview': 2, 'about': 1,
        'dorothy': 2, 'wizard': 2, 'oz': 2, 'witch': 2, 'scarecrow': 2,
        'lion': 2, 'woodman': 2, 'tin': 2, 'toto': 2, 'munchkin': 2,
        'emerald': 2, 'kansas': 2, 'cyclone': 2, 'tornado': 2
    }
    
    try:
        summaries_path = config.CHAPTER_SUMMARIES_FILE
        if not os.path.exists(summaries_path):
            logger.warning(f"[TOOL] Chapter summaries file not found at {summaries_path}")
            return "Chapter summaries file not found."

        with open(summaries_path, 'r') as f:
            summaries = json.load(f)
        
        logger.info(f"[TOOL] Loaded {len(summaries)} chapter summaries")
        
        # Combine word_to_num with Roman numerals
        word_to_num = {**config.WORD_TO_NUM, **ROMAN_TO_NUM}

        # Tokenize and filter query
        q_lower = query.lower()
        q_tokens = q_lower.split()
        meaningful_tokens = [t for t in q_tokens if t not in STOPWORDS and len(t) > 1]
        
        logger.info(f"[TOOL] Query tokens: {q_tokens}, meaningful: {meaningful_tokens}")
        
        # Detect chapter number in query (check all tokens)
        target_chapter_id = None
        for t in q_tokens:
            clean_t = t.strip('.,?!')
            if clean_t in word_to_num:
                target_chapter_id = word_to_num[clean_t]
                logger.info(f"[TOOL] Detected target chapter: {target_chapter_id} from token '{clean_t}'")
                break
        
        results = []
        for chapter_id, data in summaries.items():
            score = 0.0
            
            # If we found a specific target chapter number, boost it significantly
            is_target = (chapter_id == target_chapter_id)
            if is_target:
                score += 100  # Guarantee top rank
                logger.info(f"[TOOL] Chapter {chapter_id} is target - boosting score")
            
            # Build searchable text from summary
            title = data.get('title', '')
            summary_text = data.get('summary', '')
            text = f"chapter {chapter_id} {title} {summary_text}".lower()
            
            # Score based on meaningful tokens
            for t in meaningful_tokens:
                if t in text:
                    # Apply boost for important keywords
                    boost = BOOST_KEYWORDS.get(t, 1)
                    score += boost
            
            # Also check for partial matches on character names
            for keyword, boost in BOOST_KEYWORDS.items():
                if keyword in q_lower and keyword in text:
                    score += boost * 0.5  # Partial credit for keyword presence
            
            if score > 0:
                results.append((score, chapter_id, data))
        
        results.sort(key=lambda x: x[0], reverse=True)
        top_results = results[:3]
        
        logger.info(f"[TOOL] Found {len(results)} matching chapters, top 3 scores: {[(r[0], r[1]) for r in top_results]}")
        
        if not top_results:
            return "No relevant chapter summaries found for your query. Try asking about specific chapters or characters."

        response = "**Relevant Chapter Summaries:**\n\n"
        for score, ch_id, data in top_results:
            title = data.get('title', ch_id)
            summary = data.get('summary', 'No summary available.')
            response += f"**Chapter {ch_id} - {title}:**\n{summary}\n\n"
            
        # Also retrieve relevant chunks from metadata if available and we have a target chapter
        metadata_path = config.METADATA_FILE
        if os.path.exists(metadata_path) and target_chapter_id:
            try:
                with open(metadata_path, 'r') as f:
                    metadata = json.load(f)
                
                target_num = int(target_chapter_id)
                chapter_chunks = [m for m in metadata if m.get('chapter_number') == target_num]
                
                chunk_scores = []
                for chunk in chapter_chunks:
                    cscore = 0
                    text = chunk.get('search_text', '').lower()
                    for t in meaningful_tokens:
                        if t in text:
                            cscore += 1
                    if cscore > 0:
                        chunk_scores.append((cscore, chunk))
                
                chunk_scores.sort(key=lambda x: x[0], reverse=True)
                top_chunks = chunk_scores[:2]
                
                if top_chunks:
                    response += "\n**Relevant Excerpts:**\n"
                    for _, chunk in top_chunks:
                        response += f"- {chunk.get('original_text', '')[:300]}...\n"

            except Exception as e:
                logger.warning(f"[TOOL] Error retrieving chunks: {e}")
            
        logger.info(f"[TOOL] search_chapter_summaries returning {len(response)} chars")
        return response

    except Exception as e:
        logger.error(f"[TOOL] Error in search_chapter_summaries: {e}")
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
    logger.info(f"[TOOL] hybrid_search_vector_bm25 called with query='{query}'")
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
    logger.info(f"[TOOL] hybrid_search_vector_bm25 found {len(candidates)} candidates")
    return candidates[:top_k]

def graph_search_hipporag(query: str, top_k=20) -> List[Dict]:
    """
    Performs Graph Search (HippoRAG) using PageRank on the knowledge graph.
    """
    logger.info(f"[TOOL] graph_search_hipporag called with query='{query}'")
    
    graph_scores = {}
    
    if data_manager.triple_embeddings is None or len(data_manager.triple_embeddings) == 0:
        logger.warning("[TOOL] No triple embeddings available for graph search")
        return []
    
    # 1. Find similar triples via embedding similarity
    query_vec = data_manager.model.encode(query, convert_to_numpy=True)
    sim_t = cosine_similarity([query_vec], data_manager.triple_embeddings)[0]
    t_top = np.argsort(sim_t)[::-1][:20]
    
    candidate_triples = [data_manager.triple_metadata[i]['text'] for i in t_top]
    logger.info(f"[TOOL] Top {len(candidate_triples)} candidate triples found")
    
    # 2. LLM Filtering of Facts (with improved prompt and fallback)
    filtered_facts = candidate_triples  # Default: use all if LLM fails
    client = key_manager.get_client()
    
    if client:
        try:
            # Format triples for better readability
            formatted_triples = "\n".join([f"{i+1}. {t}" for i, t in enumerate(candidate_triples)])
            
            filter_prompt = f"""You are helping find relevant facts from "The Wonderful Wizard of Oz" for a user query.

User Query: "{query}"

Here are {len(candidate_triples)} facts from the book:
{formatted_triples}

Task: Return a JSON object with a "relevant" array containing the fact numbers (1-{len(candidate_triples)}) that are relevant to answering the user's query.

Important:
- Include facts that directly answer the query
- Include facts about characters, relationships, or events mentioned in the query
- Be generous - if a fact might help answer the query, include it
- Return at least 3-5 fact numbers if any are even remotely relevant

Example response: {{"relevant": [1, 3, 5, 7, 10]}}

Your response:"""

            completion = client.chat.completions.create(
                model=config.LLM_MODEL_NAME,
                messages=[{"role": "user", "content": filter_prompt}],
                response_format={"type": "json_object"}
            )
            res_content = completion.choices[0].message.content
            logger.info(f"[TOOL] LLM filter response: {res_content[:200]}...")
            
            parsed = json.loads(res_content)
            fact_indices = parsed.get("relevant", [])
            
            # Convert indices back to facts
            if fact_indices and isinstance(fact_indices, list):
                llm_filtered = []
                for idx in fact_indices:
                    if isinstance(idx, int) and 1 <= idx <= len(candidate_triples):
                        llm_filtered.append(candidate_triples[idx - 1])
                
                if llm_filtered:
                    filtered_facts = llm_filtered
                    logger.info(f"[TOOL] LLM filtered to {len(filtered_facts)} facts")
                else:
                    logger.warning("[TOOL] LLM returned indices but no valid facts, using top candidates")
                    filtered_facts = candidate_triples[:10]
            else:
                logger.warning("[TOOL] LLM returned empty or invalid facts, using top candidates by similarity")
                filtered_facts = candidate_triples[:10]
                
        except Exception as e:
            logger.error(f"[TOOL] LLM Filter Error in Graph Search: {e}")
            filtered_facts = candidate_triples[:10]  # Fallback
    
    logger.info(f"[TOOL] Using {len(filtered_facts)} filtered facts for PageRank")
    
    # 3. Build personalization for PageRank
    personalization = {}
    for i in t_top:
        meta = data_manager.triple_metadata[i]
        if meta['text'] in filtered_facts:
            if meta['subj'] in data_manager.graph: 
                personalization[meta['subj']] = float(sim_t[i])
            if meta['obj'] in data_manager.graph: 
                personalization[meta['obj']] = float(sim_t[i])
    
    logger.info(f"[TOOL] Personalization nodes: {len(personalization)}")
    
    # 4. Run PageRank if we have seed nodes
    if personalization:
        try:
            ppr = nx.pagerank(data_manager.graph, alpha=0.5, personalization=personalization)
            graph_scores = {n: s for n, s in ppr.items() if data_manager.graph.nodes[n].get('type') == 'passage'}
            logger.info(f"[TOOL] PageRank found {len(graph_scores)} passage nodes")
        except Exception as e:
            logger.error(f"[TOOL] PageRank error: {e}")
    else:
        logger.warning("[TOOL] No personalization nodes - falling back to hybrid search")
        # Fallback: return hybrid search results instead of empty
        return hybrid_search_vector_bm25(query, top_k)

    # 5. Format Results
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
    logger.info(f"[TOOL] graph_search_hipporag found {len(candidates)} candidates")
    
    # If still empty, fallback to hybrid
    if not candidates:
        logger.warning("[TOOL] Graph search empty, falling back to hybrid search")
        return hybrid_search_vector_bm25(query, top_k)
    
    return candidates[:top_k]
