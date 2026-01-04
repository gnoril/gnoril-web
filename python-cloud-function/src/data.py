
import json
import os
import numpy as np
import networkx as nx
from rank_bm25 import BM25Okapi
from fastembed import TextEmbedding

import gc
from . import config

class DataLoader:
    def __init__(self):
        self.triple_metadata = []
        self.triple_embeddings = None
        self.phrase_embeddings = None
        self.phrase_map = {}
        self.passage_embeddings = None
        self.passages = []
        self.graph = None
        self.bm25 = None
        self.model = None

    def load_resources(self):
        """Loads all necessary data from disk. Expects data to be pre-generated."""
        import sys
        print(f"[DATA] load_resources() called, DATA_DIR: {config.DATA_DIR}", file=sys.stderr, flush=True)
        
        if not os.path.exists(config.DATA_DIR):
            print(f"[DATA] ERROR: Data directory {config.DATA_DIR} not found", file=sys.stderr, flush=True)
            raise FileNotFoundError(f"Data directory {config.DATA_DIR} not found. Please run preprocessing first.")

        print("[DATA] Loading triple metadata", file=sys.stderr, flush=True)
        # Load Metadata - triples.json contains nested lists of [subject, relation, object]
        if os.path.exists(config.TRIPLES_FILE):
            print(f"[DATA] Loading from {config.TRIPLES_FILE}", file=sys.stderr, flush=True)
            with open(config.TRIPLES_FILE, 'r') as f:
                triples_data = json.load(f)
                # Convert nested list format to metadata format
                # triples_data is a list of lists, where each inner list is [subject, relation, object]
                self.triple_metadata = []
                total_triples = 0
                for passage_group in triples_data:
                    if isinstance(passage_group, list):
                        for triple in passage_group:
                            if isinstance(triple, list) and len(triple) >= 3:
                                # Convert [subj, rel, obj] to {subj, obj, text, passage_idx}
                                self.triple_metadata.append({
                                    'subj': triple[0],
                                    'obj': triple[2] if len(triple) > 2 else triple[1],
                                    'text': triple[1] if len(triple) > 1 else '',
                                    'passage_idx': total_triples // 10  # Approximate passage index
                                })
                                total_triples += 1
                print(f"[DATA] Loaded {len(self.triple_metadata)} triple metadata entries from {total_triples} raw triples", file=sys.stderr, flush=True)
        elif os.path.exists(config.TRIPLE_METADATA_FILE):
            print(f"[DATA] Loading from {config.TRIPLE_METADATA_FILE}", file=sys.stderr, flush=True)
            with open(config.TRIPLE_METADATA_FILE, 'r') as f:
                self.triple_metadata = json.load(f)
            print(f"[DATA] Loaded {len(self.triple_metadata)} triple metadata entries", file=sys.stderr, flush=True)
        else:
            print(f"[DATA] WARNING: Neither {config.TRIPLES_FILE} nor {config.TRIPLE_METADATA_FILE} found", file=sys.stderr, flush=True)
        
        print("[DATA] Loading triple embeddings", file=sys.stderr, flush=True)
        # Load Embeddings
        if os.path.exists(config.TRIPLE_EMBS_FILE):
            self.triple_embeddings = np.load(config.TRIPLE_EMBS_FILE, mmap_mode='r')
            print(f"[DATA] Loaded triple embeddings shape: {self.triple_embeddings.shape if self.triple_embeddings is not None else None}, dtype: {self.triple_embeddings.dtype if self.triple_embeddings is not None else 'N/A'}", file=sys.stderr, flush=True)
        else:
            print(f"[DATA] WARNING: {config.TRIPLE_EMBS_FILE} not found", file=sys.stderr, flush=True)
        
        if os.path.exists(config.PHRASE_EMBS_FILE):
            print("[DATA] Loading phrase embeddings", file=sys.stderr, flush=True)
            self.phrase_embeddings = np.load(config.PHRASE_EMBS_FILE, mmap_mode='r')
            print(f"[DATA] Loaded phrase embeddings shape: {self.phrase_embeddings.shape if self.phrase_embeddings is not None else None}, dtype: {self.phrase_embeddings.dtype if self.phrase_embeddings is not None else 'N/A'}", file=sys.stderr, flush=True)
        
        if os.path.exists(config.PHRASE_MAP_FILE):
            print("[DATA] Loading phrase map", file=sys.stderr, flush=True)
            with open(config.PHRASE_MAP_FILE, 'r') as f:
                self.phrase_map = json.load(f)

        print("[DATA] Loading passage embeddings", file=sys.stderr, flush=True)
        if os.path.exists(config.PASSAGE_EMBS_FILE):
             # Ensure float32 for FlashRank/FAISS compatibility
            self.passage_embeddings = np.load(config.PASSAGE_EMBS_FILE, mmap_mode='r')
            print(f"[DATA] Loaded passage embeddings shape: {self.passage_embeddings.shape if self.passage_embeddings is not None else None}, dtype: {self.passage_embeddings.dtype if self.passage_embeddings is not None else 'N/A'}", file=sys.stderr, flush=True)
        else:
            print(f"[DATA] WARNING: {config.PASSAGE_EMBS_FILE} not found", file=sys.stderr, flush=True)

        print("[DATA] Loading passages", file=sys.stderr, flush=True)
        if os.path.exists(config.PASSAGES_FILE):
            with open(config.PASSAGES_FILE, 'r') as f:
                data = json.load(f)
                # Assuming simple list of strings or list of objects with 'chunk_text'
                if data and isinstance(data[0], dict) and 'chunk_text' in data[0]:
                    self.passages = [item['chunk_text'] for item in data]
                else:
                    self.passages = data
            print(f"[DATA] Loaded {len(self.passages)} passages", file=sys.stderr, flush=True)
        else:
            print(f"[DATA] WARNING: {config.PASSAGES_FILE} not found", file=sys.stderr, flush=True)

        # Build Graph
        print("[DATA] Building Knowledge Graph...", file=sys.stderr, flush=True)
        self.graph = self._build_graph()
        print(f"[DATA] Graph built with {len(self.graph.nodes())} nodes and {len(self.graph.edges())} edges", file=sys.stderr, flush=True)
        
        # Build BM25
        print("[DATA] Building BM25 Index...", file=sys.stderr, flush=True)
        tokenized_corpus = [doc.lower().split() for doc in self.passages]
        self.bm25 = BM25Okapi(tokenized_corpus) if tokenized_corpus else None
        
        # Free up memory
        del tokenized_corpus
        gc.collect()
        
        print("[DATA] BM25 index built", file=sys.stderr, flush=True)
        print("[DATA] load_resources() completed", file=sys.stderr, flush=True)

    def load_model(self):
        import sys
        # Load Embedding Model
        print(f"[DATA] Loading Embedding Model: {config.EMBEDDING_MODEL_NAME}", file=sys.stderr, flush=True)
        # trust_remote_code might be needed for jina-embeddings-v2
        try:
            class FastEmbedWrapper:
                def __init__(self, model_name):
                    self.model = TextEmbedding(model_name=model_name)
                
                def encode(self, sentences, **kwargs):
                    # Handle single string
                    if isinstance(sentences, str):
                        # fastembed returns a generator of numpy arrays
                        return next(self.model.embed([sentences]))
                    # Handle list of strings
                    return list(self.model.embed(sentences))

            self.model = FastEmbedWrapper(config.EMBEDDING_MODEL_NAME)
            print("[DATA] Embedding model loaded successfully", file=sys.stderr, flush=True)
        except Exception as e:
            print(f"[DATA] ERROR loading embedding model: {e}", file=sys.stderr, flush=True)
            import traceback
            traceback.print_exc(file=sys.stderr)
            raise

    def _build_graph(self):
        G = nx.Graph()
        for i, meta in enumerate(self.triple_metadata):
            # Add entities as nodes
            G.add_node(meta['subj'], type='entity')
            G.add_node(meta['obj'], type='entity')
            G.add_edge(meta['subj'], meta['obj'], relation=meta['text'])
            
            # Add passages as nodes and link them to entities
            pid = f"passage_{meta['passage_idx']}"
            G.add_node(pid, type='passage')
            
            # Link entities to passage
            G.add_edge(meta['subj'], pid)
            G.add_edge(meta['obj'], pid)
        return G

# Singleton instance to be used across the app
data_manager = DataLoader()
