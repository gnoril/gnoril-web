
import os

# Base Directories
BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA_DIR = os.environ.get("DATA_DIR", os.path.join(BASE_DIR, "/app/hipporag_data"))

# File Paths - try actual filenames first, fallback to expected names
TRIPLES_FILE = os.path.join(DATA_DIR, "triples.json")
# Try actual filename first, then fallback
_triple_embs_actual = os.path.join(DATA_DIR, "embeddings.npy")
_triple_embs_expected = os.path.join(DATA_DIR, "triple_embeddings.npy")
TRIPLE_EMBS_FILE = _triple_embs_actual if os.path.exists(_triple_embs_actual) else _triple_embs_expected

_triple_meta_actual = os.path.join(DATA_DIR, "triples.json")
_triple_meta_expected = os.path.join(DATA_DIR, "triple_metadata.json")
TRIPLE_METADATA_FILE = _triple_meta_expected if os.path.exists(_triple_meta_expected) else _triple_meta_actual

PHRASE_EMBS_FILE = os.path.join(DATA_DIR, "phrase_embeddings.npy")
_phrase_map_actual = os.path.join(DATA_DIR, "passage_to_entities.json")
_phrase_map_expected = os.path.join(DATA_DIR, "phrase_to_index.json")
PHRASE_MAP_FILE = _phrase_map_actual if os.path.exists(_phrase_map_actual) else _phrase_map_expected

# Passage embeddings might be in embeddings.npy or separate file
_passage_embs_actual = os.path.join(DATA_DIR, "embeddings.npy")
_passage_embs_expected = os.path.join(DATA_DIR, "passage_embeddings.npy")
PASSAGE_EMBS_FILE = _passage_embs_expected if os.path.exists(_passage_embs_expected) else _passage_embs_actual

PASSAGES_FILE = os.path.join(DATA_DIR, "passages.json")
CHAPTER_SUMMARIES_FILE = os.path.join(DATA_DIR, "chapter_summaries.json")

# Model Configuration
EMBEDDING_MODEL_NAME = os.environ.get("EMBEDDING_MODEL", "jinaai/jina-embeddings-v2-small-en")
RERANK_MODEL_NAME = os.environ.get("RERANK_MODEL", "ms-marco-TinyBERT-L-2-v2")
LLM_MODEL_NAME = os.environ.get("LLM_MODEL", "gpt-oss-120b") # Cerebras model

# API Keys
CEREBRAS_API_KEYS = os.environ.get("CEREBRAS_API_KEYS", "").split(",")
if not CEREBRAS_API_KEYS or CEREBRAS_API_KEYS == ['']:
    # Fallback to single key
    single_key = os.environ.get("CEREBRAS_API_KEY")
    if single_key:
        CEREBRAS_API_KEYS = [single_key]

# Optimization
CACHE_DIR = os.path.join(BASE_DIR, "opt")
os.makedirs(CACHE_DIR, exist_ok=True)
