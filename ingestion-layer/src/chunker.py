"""
Late Chunking (Simplified)

Strategy: Create decent-sized chunks, embed each with full document context.
- Target ~500-1000 chars per chunk 
- Preserve coordinate metadata for highlighting
- Output: chunks.json + chunk_embeddings.npy
"""

import json
import logging
import os
from dataclasses import dataclass, asdict
from typing import List, Optional, Dict, Any
import numpy as np

logger = logging.getLogger(__name__)

@dataclass
class ChunkCoordinates:
    pdf_bboxes: Optional[List[Dict[str, float]]] = None
    page_range: Optional[List[int]] = None
    epub_cfi_start: Optional[str] = None
    epub_cfi_end: Optional[str] = None
    xhtml_paths: Optional[List[str]] = None

@dataclass 
class Chunk:
    chunk_id: int
    text: str
    sentence_indices: List[int]
    sentences: List[Dict]  # Full metadata for each sentence
    coordinates: ChunkCoordinates
    chapter_name: Optional[str] = None
    
    def to_dict(self) -> Dict[str, Any]:
        return asdict(self)


class LateChunker:
    """Simple late chunker - groups sentences into decent sized chunks."""
    
    def __init__(self, 
                 model_name: str = "jinaai/jina-embeddings-v2-small-en",
                 target_chars: int = 800,
                 overlap_sentences: int = 1):
        self.model_name = model_name
        self.target_chars = target_chars
        self.overlap_sentences = overlap_sentences
        self._model = None
    
    def _load_model(self):
        if self._model is None:
            from fastembed import TextEmbedding
            logger.info(f"Loading FastEmbed model: {self.model_name}")
            self._model = TextEmbedding(model_name=self.model_name)
        return self._model
    
    def create_chunks(self, sentences: List[Dict]) -> List[Chunk]:
        """Group sentences into chunks of target size."""
        if not sentences:
            return []
        
        chunks = []
        chunk_id = 0
        i = 0
        
        while i < len(sentences):
            chunk_indices = []
            chunk_texts = []
            current_len = 0
            start_i = i
            
            # Collect sentences until we hit target size
            while i < len(sentences):
                text = sentences[i].get('text', '')
                text_len = len(text)
                
                # If adding this sentence exceeds target and we have content, stop
                if current_len + text_len > self.target_chars and chunk_indices:
                    break
                
                chunk_indices.append(i)
                chunk_texts.append(text)
                current_len += text_len
                i += 1
            
            if not chunk_indices:
                break
            
            # Aggregate coordinates
            coords = self._aggregate_coordinates([sentences[x] for x in chunk_indices])
            first = sentences[chunk_indices[0]]
            
            chunks.append(Chunk(
                chunk_id=chunk_id,
                text=" ".join(chunk_texts),
                sentence_indices=chunk_indices,
                sentences=[sentences[x] for x in chunk_indices],
                coordinates=coords,
                chapter_name=first.get('chapter_name')
            ))
            chunk_id += 1
            
            # Apply overlap
            if self.overlap_sentences > 0 and i < len(sentences):
                i = max(start_i + 1, i - self.overlap_sentences)
        
        return chunks
    
    def embed_chunks(self, chunks: List[Chunk], batch_size: int = 8) -> np.ndarray:
        """Embed chunks in small batches to cap peak memory usage."""
        if not chunks:
            return np.array([])

        model = self._load_model()
        texts = [c.text for c in chunks]

        logger.info(f"Embedding {len(texts)} chunks in batches of {batch_size}...")
        all_embeddings = []
        for i in range(0, len(texts), batch_size):
            batch = texts[i:i + batch_size]
            batch_embeddings = list(model.embed(batch))
            all_embeddings.extend(batch_embeddings)
            logger.info(f"  Embedded batch {i // batch_size + 1}/{(len(texts) + batch_size - 1) // batch_size}")

        return np.array(all_embeddings, dtype=np.float32)

    
    def _aggregate_coordinates(self, sentences: List[Dict]) -> ChunkCoordinates:
        pdf_bboxes = []
        pages = set()
        cfi_list = []
        xhtml_paths = set()
        
        for sent in sentences:
            if sent.get('bounding_boxes'):
                pdf_bboxes.extend(sent['bounding_boxes'])
            if sent.get('page_number'):
                pages.add(sent['page_number'])
            if sent.get('cfi'):
                cfi_list.append(sent['cfi'])
            if sent.get('xhtml_path'):
                xhtml_paths.add(sent['xhtml_path'])
        
        return ChunkCoordinates(
            pdf_bboxes=pdf_bboxes if pdf_bboxes else None,
            page_range=sorted(list(pages)) if pages else None,
            epub_cfi_start=cfi_list[0] if cfi_list else None,
            epub_cfi_end=cfi_list[-1] if cfi_list else None,
            xhtml_paths=list(xhtml_paths) if xhtml_paths else None
        )



def chunk_document(enriched_json_path: str,
                   model_name: str = "jinaai/jina-embeddings-v2-small-en",
                   target_chars: int = 800) -> int:
    """
    Create chunks from enriched document and generate embeddings.
    
    Outputs:
    - {base}_chunks.json: Chunk metadata (text, coords, etc.) + TOC + Summaries
    - {base}_chunk_embeddings.npy: Embedding matrix [num_chunks, dim]
    
    Returns: Number of chunks created
    """
    
    with open(enriched_json_path, 'r', encoding='utf-8') as f:
        data = json.load(f)
    sentences = data.get('sentences', [])
    toc = data.get('toc', [])
    summaries = data.get('chapters', []) # 'chapters' key holds summaries in save_enriched_data
    
    if not sentences:
        logger.warning("No sentences found in enriched data")
        return 0
    
    # Create chunker and process
    chunker = LateChunker(model_name=model_name, target_chars=target_chars)
    chunks = chunker.create_chunks(sentences)
    
    if not chunks:
        logger.warning("No chunks created")
        return 0
    
    logger.info(f"Created {len(chunks)} chunks from {len(sentences)} sentences")
    
    # Embed chunks
    embeddings = chunker.embed_chunks(chunks)
    logger.info(f"Generated embeddings with shape {embeddings.shape}")

    # Free the embedding model from RAM immediately after use — it occupies
    # ~2-3 GB and is not needed for the rest of the pipeline.
    chunker._model = None
    import gc; gc.collect()

    
    # Determine output paths
    base_path = enriched_json_path.rsplit('.', 1)[0].replace('_enriched', '')
    chunks_path = base_path + '_chunks.json'
    embeddings_path = base_path + '_chunk_embeddings.npy'
    
    # Construct book_meta
    metadata = data.get('metadata', {})
    book_meta = {
        'title': metadata.get('title', ''),
        'author': metadata.get('author', ''),
        'num_chunks': len(chunks),
        'embedding_dim': int(embeddings.shape[1]) if len(embeddings.shape) > 1 else 0
    }
    
    # Save chunks metadata along with TOC and Summzarise
    chunks_data = {
        'book_meta': book_meta,
        'toc': toc,
        'chunks': [c.to_dict() for c in chunks],
        'chapter_details': summaries
    }
    with open(chunks_path, 'w', encoding='utf-8') as f:
        json.dump(chunks_data, f, indent=2)
    logger.info(f"Saved chunk metadata (with TOC/Summaries) to {chunks_path}")
    
    # Save embeddings
    np.save(embeddings_path, embeddings)
    logger.info(f"Saved embeddings to {embeddings_path}")
    
    return len(chunks)

