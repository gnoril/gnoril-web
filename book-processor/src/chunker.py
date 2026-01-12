"""
True Late Chunking (ONNX + Numba Optimized)

Strategy: "Embed Globally, Pool Locally" (Lightweight ONNX + JIT)
1. Pass full document block (8k tokens) to Jina v2 ONNX model
2. Extract token-level embeddings (last_hidden_state) as NumPy array
3. Convert to Numba-compatible view (avoiding copies where possible)
4. JIT-compiled Mean Pooling for sentences
5. Group sentences into chunks

Stack:
- Inference: ONNX Runtime (fastembed)
- Compute: Numba JIT (Compiled machine code for loops)
- Storage: array.array (efficient buffers)
- Vector Ops: SimSIMD ready
"""

import json
import logging
import os
import array
from dataclasses import dataclass, asdict
from typing import List, Optional, Dict, Any, Tuple
import numpy as np
import numba
from numba import jit

# SimSIMD for future ops
try:
    import simsimd
except ImportError:
    pass

logger = logging.getLogger(__name__)

@dataclass
class ChunkCoordinates:
    pdf_bboxes: Optional[List[Dict[str, float]]] = None
    page_range: Optional[List[int]] = None
    epub_cfi_start: Optional[str] = None
    epub_cfi_end: Optional[str] = None
    xhtml_paths: Optional[List[str]] = None

@dataclass 
class LateChunk:
    chunk_id: int
    text: str
    embedding: List[float]
    sentence_indices: List[int]
    token_start: int
    token_end: int
    coordinates: ChunkCoordinates
    chapter_name: Optional[str] = None
    hierarchy_level: Optional[int] = None
    
    def to_dict(self) -> Dict[str, Any]:
        d = asdict(self)
        if hasattr(d['embedding'], 'tolist'):
            d['embedding'] = d['embedding'].tolist()
        return d

# --- Numba Kernels ---

@jit(nopython=True, fastmath=True)
def jit_mean_pool_on_indices(token_embeddings, indices_array):
    """
    Pool specific row indices from the embedding matrix.
    token_embeddings: 2D array (float32) [seq_len, dim]
    indices_array: 1D array (int64) of row indices to pool
    """
    n_rows = len(indices_array)
    dim = token_embeddings.shape[1]
    
    if n_rows == 0:
        return np.zeros((dim,), dtype=np.float32)
        
    sum_vec = np.zeros((dim,), dtype=np.float32)
    
    for i in range(n_rows):
        idx = indices_array[i]
        for j in range(dim):
            sum_vec[j] += token_embeddings[idx, j]
            
    for j in range(dim):
        sum_vec[j] /= n_rows
        
    return sum_vec

@jit(nopython=True, fastmath=True)
def jit_mean_pool_chunk(chunk_vectors, dim):
    """
    Pool a list of sentence vectors into a chunk vector.
    chunk_vectors: 2D array [num_sentences, dim]
    """
    n_vecs = chunk_vectors.shape[0]
    if n_vecs == 0:
        return np.zeros((dim,), dtype=np.float32)
        
    sum_vec = np.zeros((dim,), dtype=np.float32)
    for i in range(n_vecs):
        for j in range(dim):
            sum_vec[j] += chunk_vectors[i, j]
            
    for j in range(dim):
        sum_vec[j] /= n_vecs
        
    return sum_vec

# ---------------------

class ONNXNumbaChunker:
    
    def __init__(self, 
                 model_name: str = "jinaai/jina-embeddings-v2-small-en",
                 target_tokens: int = 512,
                 overlap_tokens: int = 64):
        self.model_name = model_name
        self.target_tokens = target_tokens
        self.overlap_tokens = overlap_tokens
        self._model = None
        self._tokenizer = None
    
    def _load_model(self):
        if self._model is None:
            try:
                from fastembed import TextEmbedding
                logger.info(f"Loading FastEmbed model: {self.model_name}")
                self._model = TextEmbedding(model_name=self.model_name)
                self._tokenizer = self._model.model.tokenizer
            except ImportError:
                raise ImportError("fastembed not installed.")
        return self._model

    def late_chunk_document(self, sentences: List[Dict]) -> Dict[int, np.ndarray]:
        """Late Chunking at Sentence Level: Embed with full context, return per-sentence embeddings."""
        if not sentences: return {}
        
        fastembed_model = self._load_model()
        logger.info("FastEmbed model loaded successfully. Initializing session...")
        
        try:
             # FastEmbed -> TextEmbeddingWorker -> ONNXEmbedding (which IS the session wrapper or has it)
             # debug revealed: model.model.model is the InferenceSession
             ort_session = fastembed_model.model.model
        except AttributeError:
            logger.warning("Could not access ONNX session directly.")
            return {}

        full_text_list = [s.get('text', '') for s in sentences]
        
        sentence_embeddings_map = {} # buffer_idx -> embedding_array (numpy for now, fed to numba)
        
        # We need to process in batches of 8192 tokens
        # Estimate total batches for progress
        total_batches_est = len(sentences) // 20  # rough guess
        batch_count = 0
        
        logger.info("Starting chunking loop...")
        i = 0
        while i < len(sentences):
            batch_count += 1
            if batch_count % 5 == 0:
                logger.info(f"Processing chunking batch {batch_count} (sentence {i}/{len(sentences)})...")
                
            batch_indices = []
            batch_texts = []
            current_tokens = 0
            
            while i < len(sentences):
                text = full_text_list[i]
                est = len(text) // 3 + 2 
                if current_tokens + est > 2000:  # Reduced from 8000 for faster inference
                    if batch_indices: break
                
                batch_indices.append(i)
                batch_texts.append(text)
                current_tokens += est
                i += 1
            
            batch_full_text = " ".join(batch_texts)
            logger.info(f"Batch {batch_count}: Prepared text (len={len(batch_full_text)}), encoding...")
            
            encoded = self._tokenizer.encode_batch([batch_full_text])
            enc = encoded[0]
            
            # Prepare ONNX Inputs
            # Numba handles numpy arrays natively, so we keep input_ids as numpy
            input_ids = np.array(enc.ids, dtype=np.int64).reshape(1, -1)
            attention_mask = np.array(enc.attention_mask, dtype=np.int64).reshape(1, -1)
            token_type_ids = np.zeros_like(input_ids)
            
            ort_inputs = {
                ort_session.get_inputs()[0].name: input_ids,
                ort_session.get_inputs()[1].name: attention_mask,
                ort_session.get_inputs()[2].name: token_type_ids
            }
            
            logger.info(f"Batch {batch_count}: Running ONNX inference (seq_len={input_ids.shape[1]})...")
            ort_outs = ort_session.run(None, ort_inputs)
            logger.info(f"Batch {batch_count}: ONNX inference complete.")
            
            # token_embeddings is numpy float32 array (seq_len, dim)
            token_embeddings = ort_outs[0][0] 
            
            # Use Tokenizer Offsets to identify sentence spans
            offsets = enc.offsets
            current_char = 0
            
            # Optimization: Use a sliding pointer for offsets since they are sequential
            offset_ptr = 0
            num_offsets = len(offsets)
            
            logger.info(f"Batch {batch_count}: Mapping tokens to {len(batch_indices)} sentences...")
            
            for idx, text in zip(batch_indices, batch_texts):
                start_char_idx = current_char
                end_char_idx = current_char + len(text)
                current_char = end_char_idx + 1 
                
                sent_token_indices = []
                
                # 1. Advance pointer to start of this sentence
                while offset_ptr < num_offsets:
                    o_start, _ = offsets[offset_ptr]
                    if o_start >= start_char_idx:
                        break
                    offset_ptr += 1
                
                # 2. Collect tokens within this sentence
                # Use a temp pointer to scan forward
                temp_ptr = offset_ptr
                while temp_ptr < num_offsets:
                    o_start, o_end = offsets[temp_ptr]
                    
                    # If token starts beyond the sentence, stop
                    if o_start >= end_char_idx:
                        break
                        
                    # If strict containment is preferred:
                    if o_end <= end_char_idx:
                        sent_token_indices.append(temp_ptr)
                    
                    temp_ptr += 1
                
                # Update main pointer to where we left off (or close to it)
                # Next sentence starts at end_char_idx + 1, so its tokens must start >= end_char_idx
                offset_ptr = temp_ptr
                
                if sent_token_indices:
                    indices_arr = np.array(sent_token_indices, dtype=np.int64)
                    
                    # First call triggers Numba JIT compilation (can be slow)
                    if batch_count == 1 and idx == batch_indices[0]:
                        logger.info("First Numba JIT call (compiling kernel, may take a moment)...")
                    
                    # Call Numba Function
                    pooled_vec = jit_mean_pool_on_indices(token_embeddings, indices_arr)
                    sentence_embeddings_map[idx] = pooled_vec
                else:
                    dim = token_embeddings.shape[1]
                    sentence_embeddings_map[idx] = np.zeros((dim,), dtype=np.float32)
            
            logger.info(f"Batch {batch_count}: Processing complete.")

        # Return sentence-level embeddings (Late Chunking at Sentence Level)
        logger.info(f"Generated {len(sentence_embeddings_map)} sentence embeddings with full-context")
        return sentence_embeddings_map

    def _group_chunks(self, sentences, embeddings_map, text_list):
        chunks = []
        chunk_id = 0
        i = 0
        
        # Determine dimension from first embedding
        dim = 0
        if embeddings_map:
            dim = next(iter(embeddings_map.values())).shape[0]
        
        while i < len(sentences):
            chunk_indices = []
            chunk_vecs_list = []
            current_len = 0
            start_i = i
            
            while i < len(sentences):
                text_len = len(text_list[i])
                if current_len + text_len > self.target_tokens * 4: 
                    if chunk_indices: break
                
                chunk_indices.append(i)
                # Ensure we have a valid vector
                vec = embeddings_map.get(i)
                if vec is None: vec = np.zeros((dim,), dtype=np.float32)
                chunk_vecs_list.append(vec)
                
                current_len += text_len
                i += 1
                
            if not chunk_indices: break
            
            # Combine vectors into a matrix for Numba pooling
            # Using np.stack is efficient enough here
            if chunk_vecs_list:
                chunk_matrix = np.stack(chunk_vecs_list)
                chunk_emb = jit_mean_pool_chunk(chunk_matrix, dim)
            else:
                chunk_emb = np.zeros((dim,), dtype=np.float32)
            
            # Metadata
            coords = self._aggregate_coordinates([sentences[x] for x in chunk_indices])
            first = sentences[chunk_indices[0]]
            
            chunks.append(LateChunk(
                chunk_id=chunk_id,
                text=" ".join([text_list[x] for x in chunk_indices]),
                embedding=chunk_emb.tolist(),
                sentence_indices=chunk_indices,
                token_start=0, token_end=0,
                coordinates=coords,
                chapter_name=first.get('chapter_name'),
                hierarchy_level=first.get('hierarchy_level')
            ))
            chunk_id += 1
            
            if self.overlap_tokens > 0 and i < len(sentences):
                i = max(start_i + 1, i - 1)
        
        return chunks

    def _aggregate_coordinates(self, sentences: List[Dict]) -> ChunkCoordinates:
        pdf_bboxes = []
        pages = set()
        cfi_list = []
        xhtml_paths = set()
        for sent in sentences:
            if sent.get('bounding_boxes'): pdf_bboxes.extend(sent['bounding_boxes'])
            if sent.get('page_number'): pages.add(sent['page_number'])
            if sent.get('cfi'): cfi_list.append(sent['cfi'])
            if sent.get('xhtml_path'): xhtml_paths.add(sent['xhtml_path'])
        
        return ChunkCoordinates(
            pdf_bboxes=pdf_bboxes if pdf_bboxes else None,
            page_range=sorted(list(pages)) if pages else None,
            epub_cfi_start=cfi_list[0] if cfi_list else None,
            epub_cfi_end=cfi_list[-1] if cfi_list else None,
            xhtml_paths=list(xhtml_paths) if xhtml_paths else None
        )

# API Wrapper
def chunk_document(enriched_json_path: str,
                   output_path: Optional[str] = None,
                   model_name: str = "jinaai/jina-embeddings-v2-small-en",
                   target_tokens: int = 512) -> int:
    """
    Late Chunking at Sentence Level.
    Returns the number of sentence embeddings generated.
    Saves embeddings to _sentence_embeddings.npy file.
    """
    
    with open(enriched_json_path, 'r', encoding='utf-8') as f:
        data = json.load(f)
    sentences = data.get('sentences', [])
    
    chunker = ONNXNumbaChunker(model_name=model_name, target_tokens=target_tokens)
    sentence_embeddings_map = chunker.late_chunk_document(sentences)
    
    num_sentences = len(sentences)
    
    # Save sentence embeddings for Graph Builder / SentGraph
    if sentence_embeddings_map:
        # Determine dimension from first embedding
        dim = next(iter(sentence_embeddings_map.values())).shape[0]
        
        # Create a matrix [num_sentences, dim]
        emb_matrix = np.zeros((num_sentences, dim), dtype=np.float32)
        
        for idx in range(num_sentences):
            if idx in sentence_embeddings_map:
                emb_matrix[idx] = sentence_embeddings_map[idx]
        
        # Determine path for embeddings
        emb_path = enriched_json_path.rsplit('.', 1)[0].replace('_enriched', '') + '_sentence_embeddings.npy'
             
        np.save(emb_path, emb_matrix)
        logger.info(f"Saved {num_sentences} sentence embeddings (dim={dim}) to {emb_path}")
            
    return num_sentences
