
import json
import os
import numpy as np
import torch
from sentence_transformers import SentenceTransformer
import sys

# Add parent dir to path to import src
sys.path.append(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from src import config

def preprocess():
    """
    Reads triples.json and passages.json from DATA_DIR.
    Generates embeddings and metadata files.
    """
    print(f"Starting preprocessing in {config.DATA_DIR}")
    
    if not os.path.exists(config.TRIPLES_FILE):
        print(f"Error: {config.TRIPLES_FILE} not found. Please place your raw data there.")
        return

    # Load Model
    print("Loading model...")
    model = SentenceTransformer(config.EMBEDDING_MODEL_NAME, trust_remote_code=True)

    # 1. Process Triples
    print("Processing Triples...")
    with open(config.TRIPLES_FILE, 'r') as f:
        # Expecting: list of lists of [sub, pred, obj] OR dict with 'triples' key
        raw_data = json.load(f)
        # Adapt based on user snippet structure: "passage_triples_list" (list of lists)
        if isinstance(raw_data, dict):
            passage_triples_list = raw_data.get('triples', [])
        else:
            passage_triples_list = raw_data

    triple_strings = []
    triple_metadata = []
    unique_phrases = set()
    
    for passage_idx, triples in enumerate(passage_triples_list):
        for subj, pred, obj in triples:
            text_rep = f"{subj} {pred} {obj}"
            triple_strings.append(text_rep)
            unique_phrases.add(subj)
            unique_phrases.add(obj)
            
            triple_metadata.append({
                "text": text_rep,
                "subj": subj,
                "obj": obj,
                "passage_idx": passage_idx
            })
            
    # Save Metadata
    with open(config.TRIPLE_METADATA_FILE, 'w') as f:
        json.dump(triple_metadata, f, indent=2)

    # Embed Triples
    if triple_strings:
        print(f"Embedding {len(triple_strings)} triples...")
        triple_embeddings = model.encode(triple_strings, batch_size=32, show_progress_bar=True, convert_to_numpy=True)
        np.save(config.TRIPLE_EMBS_FILE, triple_embeddings)

    # Embed Phrases (Entities)
    unique_phrases_list = list(unique_phrases)
    if unique_phrases_list:
        print(f"Embedding {len(unique_phrases_list)} unique phrases...")
        phrase_embeddings = model.encode(unique_phrases_list, batch_size=32, show_progress_bar=True, convert_to_numpy=True)
        np.save(config.PHRASE_EMBS_FILE, phrase_embeddings)
        
        phrase_map = {phrase: i for i, phrase in enumerate(unique_phrases_list)}
        with open(config.PHRASE_MAP_FILE, 'w') as f:
            json.dump(phrase_map, f, indent=2)

    # 2. Process Passages
    # Expecting passages.json to contain the full text corresponding to passage_idx
    if os.path.exists(config.PASSAGES_FILE):
        print("Processing Passages...")
        with open(config.PASSAGES_FILE, 'r') as f:
            passages = json.load(f)
        
        # Extract text list
        text_list = []
        if passages and isinstance(passages[0], dict) and 'chunk_text' in passages[0]:
            text_list = [p['chunk_text'] for p in passages]
        else:
            text_list = passages

        if text_list:
            print(f"Embedding {len(text_list)} passages...")
            passage_embeddings = model.encode(text_list, batch_size=32, show_progress_bar=True, convert_to_numpy=True)
            np.save(config.PASSAGE_EMBS_FILE, passage_embeddings)
            
    print("✅ Preprocessing complete.")

if __name__ == "__main__":
    preprocess()
