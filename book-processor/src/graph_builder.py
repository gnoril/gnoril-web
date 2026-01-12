"""
AsyncRSTGraphBuilder - SentGraph Knowledge Graph Construction

Builds a NetworkX graph where every node is "Rich" containing:
- Text content
- Embedding vectors for semantic search
- Physical coordinates (bounding boxes / CFI) for UI highlighting

Node Types:
- Vs (Sentence Node): Individual sentences with coordinates
- Vt (Topic Node): Chapter summaries linked to sentence ranges

Edge Types:
- contains: Topic → Sentence relationship
- RST relations: Sequence, Contrast, Cause, Elaboration, Background
"""

import asyncio
import json
import logging
import os
from dataclasses import dataclass, field
from typing import List, Dict, Optional, Any, Tuple

import networkx as nx
import numpy as np
from google import genai
from src.cost_tracker import CostTracker

logger = logging.getLogger(__name__)


@dataclass
class RSTRelation:
    """Detected RST relation between sentences"""
    source_idx: int
    target_idx: int
    relation_type: str
    confidence: float = 1.0


class AsyncRSTGraphBuilder:
    """
    Builds a Knowledge Graph for the SentGraph RAG architecture.
    
    The graph acts as a "Curator" combining:
    1. Sentence nodes with embeddings + coordinates
    2. Topic nodes from chapter summaries
    3. RST rhetorical relations between sentences
    """
    
    # RST relation types we detect
    RST_RELATIONS = [
        "Sequence",      # Narrative flow (then, next, after)
        "Contrast",      # Opposing ideas (but, however, although)
        "Cause",         # Causal relationship (because, therefore, so)
        "Elaboration",   # Expanding on prior claim (for example, specifically)
        "Background",    # Contextual setup (provides background for)
    ]
    
    def __init__(
        self,
        sentences: List[Dict],
        chapter_summaries: List[Any],
        embeddings_path: str,
        cost_tracker: Optional[CostTracker] = None,
        max_concurrent: int = 5,
        batch_size: int = 8,
    ):
        """
        Args:
            sentences: List of sentence dicts from enriched JSON
            chapter_summaries: List of ChapterSummary objects/dicts
            embeddings_path: Path to _sentence_embeddings.npy file
            cost_tracker: Optional tracker for LLM costs
            max_concurrent: Max concurrent LLM calls (prevents 429 errors)
            batch_size: Sentences per RST analysis batch
        """
        self.sentences = sentences
        self.chapter_summaries = chapter_summaries
        self.embeddings_path = embeddings_path
        self.cost_tracker = cost_tracker
        self.max_concurrent = max_concurrent
        self.batch_size = batch_size
        
        # Load embeddings matrix
        self.embeddings: Optional[np.ndarray] = None
        if os.path.exists(embeddings_path):
            self.embeddings = np.load(embeddings_path)
            logger.info(f"Loaded embeddings: {self.embeddings.shape}")
        else:
            logger.warning(f"Embeddings file not found: {embeddings_path}")
        
        # Initialize graph
        self.graph = nx.DiGraph()
        
        # Gemini client for RST detection
        self._client = None
    
    def _get_client(self) -> genai.Client:
        """Lazy-load Gemini client"""
        if self._client is None:
            api_key = os.environ.get("GEMINI_API_KEY")
            if not api_key:
                raise ValueError("GEMINI_API_KEY environment variable not set")
            self._client = genai.Client(api_key=api_key)
        return self._client
    
    def _build_skeleton(self) -> nx.DiGraph:
        """
        Build the graph skeleton with all nodes (no RST edges yet).
        
        Creates:
        - Sentence nodes (Vs) with vectors and coordinates
        - Topic nodes (Vt) from chapter summaries
        - 'contains' edges from topics to sentences
        """
        logger.info(f"Building graph skeleton with {len(self.sentences)} sentences...")
        
        # --- Create Sentence Nodes ($V_s$) ---
        for idx, sent in enumerate(self.sentences):
            node_id = f"sent_{idx}"
            
            # NOTE: Vectors are NOT stored in graph JSON to avoid bloat.
            # C++ reader links nodes to _sentence_embeddings.npy by sentence_idx.
            
            # Serialize bounding boxes to JSON if present
            bbox_json = None
            if sent.get("bounding_boxes"):
                bbox_json = json.dumps(sent["bounding_boxes"])
            
            # Add sentence node (no vector - stored in NPY file)
            self.graph.add_node(
                node_id,
                type="Vs",
                text=sent.get("text", ""),
                bbox=bbox_json,
                cfi=sent.get("cfi"),
                page=sent.get("page_number"),
                chapter_name=sent.get("chapter_name"),
                hierarchy_level=sent.get("hierarchy_level"),
                sentence_idx=idx,  # Use this to lookup vector in NPY
            )
        
        logger.info(f"Created {len(self.sentences)} sentence nodes")
        
        # --- Create Topic Nodes ($V_t$) ---
        for ch_idx, chapter in enumerate(self.chapter_summaries):
            # Handle both dict and object formats
            if hasattr(chapter, "to_dict"):
                ch_data = chapter.to_dict()
            elif isinstance(chapter, dict):
                ch_data = chapter
            else:
                continue
            
            node_id = f"topic_{ch_idx}"
            chapter_name = ch_data.get("name") or ch_data.get("chapter_name", f"Chapter {ch_idx + 1}")
            
            self.graph.add_node(
                node_id,
                type="Vt",
                chapter_name=chapter_name,
                summary=ch_data.get("summary", ""),
                key_characters=ch_data.get("key_characters", []),
                key_events=ch_data.get("key_events", []),
                sentence_start=ch_data.get("sentence_start"),
                sentence_end=ch_data.get("sentence_end"),
            )
            
            # Add 'contains' edges from topic to its sentences
            start = ch_data.get("sentence_start", 0)
            end = ch_data.get("sentence_end", len(self.sentences))
            
            for sent_idx in range(start, min(end, len(self.sentences))):
                self.graph.add_edge(
                    node_id,
                    f"sent_{sent_idx}",
                    relation_type="contains"
                )
        
        logger.info(f"Created {len(self.chapter_summaries)} topic nodes with 'contains' edges")
        
        return self.graph
    
    async def _detect_rst_relations_batch(
        self,
        batch_start: int,
        semaphore: asyncio.Semaphore
    ) -> List[RSTRelation]:
        """
        Ask LLM to find RST relations in a batch of consecutive sentences.
        
        Uses 0-based RELATIVE indices in prompt for better LLM accuracy,
        then maps back to absolute indices for the graph.
        
        Args:
            batch_start: Starting sentence index (absolute)
            semaphore: Concurrency limiter
            
        Returns:
            List of detected RST relations (with absolute indices)
        """
        async with semaphore:
            batch_end = min(batch_start + self.batch_size, len(self.sentences))
            batch_size_actual = batch_end - batch_start
            
            # Build context with RELATIVE 0-based indices for LLM
            context_lines = []
            for rel_idx, abs_idx in enumerate(range(batch_start, batch_end)):
                text = self.sentences[abs_idx].get("text", "")
                context_lines.append(f"[{rel_idx}] {text}")  # Use relative index!
            
            context = "\n".join(context_lines)
            
            prompt = f"""Analyze these consecutive sentences and identify rhetorical relations between them.

SENTENCES:
{context}

RELATION TYPES:
- Sequence: Narrative flow (then, next, after)
- Contrast: Opposing ideas (but, however, although)
- Cause: Causal relationship (because, therefore, so)
- Elaboration: Expanding on prior claim (for example, specifically)
- Background: Contextual setup

OUTPUT FORMAT (JSON array):
[{{"source": <source_idx>, "target": <target_idx>, "relation": "<type>"}}]

IMPORTANT: Use the indices shown above (0 to {batch_size_actual - 1}).
Only include relations where sentences are clearly connected. Return empty array [] if no clear relations.
Respond ONLY with the JSON array, no explanation."""

            try:
                client = self._get_client()
                response = await asyncio.to_thread(
                    client.models.generate_content,
                    model="gemini-flash-lite-latest",
                    contents=prompt
                )
                
                # Record cost if tracker is available
                if self.cost_tracker:
                    self.cost_tracker.record_from_response("graph_rst_detection", response)
                
                # Parse response
                text = response.text.strip()
                # Handle markdown code blocks
                if text.startswith("```"):
                    text = text.split("```")[1]
                    if text.startswith("json"):
                        text = text[4:]
                    text = text.strip()
                
                relations_data = json.loads(text)
                
                relations = []
                for rel in relations_data:
                    rel_source = rel.get("source")  # Relative index from LLM
                    rel_target = rel.get("target")  # Relative index from LLM
                    rel_type = rel.get("relation", "").capitalize()
                    
                    # Validate relative indices are within batch
                    if (
                        rel_source is not None and rel_target is not None and
                        0 <= rel_source < batch_size_actual and
                        0 <= rel_target < batch_size_actual and
                        rel_type in self.RST_RELATIONS
                    ):
                        # Convert RELATIVE indices back to ABSOLUTE
                        abs_source = batch_start + rel_source
                        abs_target = batch_start + rel_target
                        
                        relations.append(RSTRelation(
                            source_idx=abs_source,
                            target_idx=abs_target,
                            relation_type=rel_type
                        ))
                
                return relations
                
            except json.JSONDecodeError as e:
                logger.warning(f"Failed to parse RST response for batch {batch_start}: {e}")
                return []
            except Exception as e:
                logger.warning(f"RST detection failed for batch {batch_start}: {e}")
                return []
    
    async def _build_rst_edges(self) -> int:
        """
        Process all sentence batches in parallel to detect RST relations.
        
        Returns:
            Number of RST edges added
        """
        if not self.sentences:
            return 0
        
        logger.info(f"Detecting RST relations across {len(self.sentences)} sentences...")
        
        # Create semaphore for rate limiting
        semaphore = asyncio.Semaphore(self.max_concurrent)
        
        # Create tasks for all batches
        tasks = []
        for batch_start in range(0, len(self.sentences), self.batch_size):
            task = self._detect_rst_relations_batch(batch_start, semaphore)
            tasks.append(task)
        
        logger.info(f"Processing {len(tasks)} batches with max {self.max_concurrent} concurrent...")
        
        # Execute all tasks
        results = await asyncio.gather(*tasks, return_exceptions=True)
        
        # Add RST edges to graph
        edge_count = 0
        relation_counts = {r: 0 for r in self.RST_RELATIONS}
        
        for result in results:
            if isinstance(result, Exception):
                logger.warning(f"Batch failed: {result}")
                continue
            
            for rel in result:
                source_node = f"sent_{rel.source_idx}"
                target_node = f"sent_{rel.target_idx}"
                
                # Add edge if both nodes exist
                if (
                    self.graph.has_node(source_node) and
                    self.graph.has_node(target_node)
                ):
                    self.graph.add_edge(
                        source_node,
                        target_node,
                        relation_type=rel.relation_type,
                        confidence=rel.confidence
                    )
                    edge_count += 1
                    relation_counts[rel.relation_type] += 1
        
        logger.info(f"Added {edge_count} RST edges: {relation_counts}")
        return edge_count
    
    async def build_full_graph(self) -> nx.DiGraph:
        """
        Build the complete SentGraph knowledge graph.
        
        1. Create sentence nodes with embeddings and coordinates
        2. Create topic nodes from chapter summaries
        3. Detect and add RST relation edges
        
        Returns:
            The constructed NetworkX DiGraph
        """
        logger.info("Building full SentGraph knowledge graph...")
        
        # Step 1: Build skeleton (nodes + contains edges)
        self._build_skeleton()
        
        # Step 2: Add RST relation edges (async LLM calls)
        rst_edges = await self._build_rst_edges()
        
        # Log final statistics
        num_nodes = self.graph.number_of_nodes()
        num_edges = self.graph.number_of_edges()
        
        sent_nodes = sum(1 for _, d in self.graph.nodes(data=True) if d.get("type") == "Vs")
        topic_nodes = sum(1 for _, d in self.graph.nodes(data=True) if d.get("type") == "Vt")
        
        logger.info(
            f"SentGraph complete: {num_nodes} nodes ({sent_nodes} Vs, {topic_nodes} Vt), "
            f"{num_edges} edges ({rst_edges} RST relations)"
        )
        
        return self.graph
    
    def save_graph(self, output_path: str) -> None:
        """
        Save graph to JSON file in node-link format.
        
        Args:
            output_path: Path to save the graph JSON
        """
        # Convert to node-link format (handles most attribute types)
        data = nx.node_link_data(self.graph)
        
        # Add metadata
        data["metadata"] = {
            "num_sentences": len(self.sentences),
            "num_chapters": len(self.chapter_summaries),
            "has_embeddings": self.embeddings is not None,
        }
        
        with open(output_path, "w", encoding="utf-8") as f:
            json.dump(data, f, indent=2)
        
        logger.info(f"Saved graph to {output_path}")
    
    @staticmethod
    def load_graph(graph_path: str) -> nx.DiGraph:
        """
        Load graph from JSON file.
        
        Args:
            graph_path: Path to the graph JSON file
            
        Returns:
            Loaded NetworkX DiGraph
        """
        with open(graph_path, "r", encoding="utf-8") as f:
            data = json.load(f)
        
        return nx.node_link_graph(data)


# --- Convenience API ---

async def build_sentgraph(
    enriched_json_path: str,
    embeddings_path: Optional[str] = None,
    output_path: Optional[str] = None,
    cost_tracker: Optional[CostTracker] = None,
    max_concurrent: int = 5,
) -> nx.DiGraph:
    """
    Build SentGraph from enriched document data.
    
    Args:
        enriched_json_path: Path to _enriched.json file
        embeddings_path: Path to _sentence_embeddings.npy (auto-detected if None)
        output_path: Path to save graph JSON (auto-generated if None)
        cost_tracker: Optional tracker for LLM costs
        max_concurrent: Max concurrent LLM calls
        
    Returns:
        The constructed knowledge graph
    """
    # Load enriched data
    with open(enriched_json_path, "r", encoding="utf-8") as f:
        data = json.load(f)
    
    sentences = data.get("sentences", [])
    chapters = data.get("chapters", [])
    
    # Auto-detect embeddings path
    if embeddings_path is None:
        base = enriched_json_path.rsplit(".", 1)[0].replace("_enriched", "")
        embeddings_path = f"{base}_sentence_embeddings.npy"
    
    # Build graph
    builder = AsyncRSTGraphBuilder(
        sentences=sentences,
        chapter_summaries=chapters,
        embeddings_path=embeddings_path,
        cost_tracker=cost_tracker,
        max_concurrent=max_concurrent,
    )
    
    graph = await builder.build_full_graph()
    
    # Save if output path specified
    if output_path is None:
        base = enriched_json_path.rsplit(".", 1)[0].replace("_enriched", "")
        output_path = f"{base}_graph.json"
    
    builder.save_graph(output_path)
    
    return graph
