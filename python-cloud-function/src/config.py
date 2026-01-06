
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
PASSAGES_FILE = os.path.join(DATA_DIR, "passages.json")
CHAPTER_SUMMARIES_FILE = os.path.join(DATA_DIR, "chapter_summaries.json")
METADATA_FILE = os.path.join(DATA_DIR, "metadata.json")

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

# Chapter Number Mapping
WORD_TO_NUM = {
    "one": "1", "first": "1", "1": "1",
    "two": "2", "second": "2", "2": "2",
    "three": "3", "third": "3", "3": "3",
    "four": "4", "fourth": "4", "4": "4",
    "five": "5", "fifth": "5", "5": "5",
    "six": "6", "sixth": "6", "6": "6",
    "seven": "7", "seventh": "7", "7": "7",
    "eight": "8", "eighth": "8", "8": "8",
    "nine": "9", "ninth": "9", "9": "9",
    "ten": "10", "tenth": "10", "10": "10",
    "eleven": "11", "11": "11",
    "twelve": "12", "12": "12",
    "thirteen": "13", "13": "13",
    "fourteen": "14", "14": "14",
    "fifteen": "15", "15": "15",
    "sixteen": "16", "16": "16",
    "seventeen": "17", "17": "17",
    "eighteen": "18", "18": "18",
    "nineteen": "19", "19": "19",
    "twenty": "20", "20": "20", 
    "twenty-one": "21", "twenty-two": "22", "twenty-three": "23", "twenty-four": "24"
}
