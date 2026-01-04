
import os
import sys

# Ensure src parent directory is in pythonpath
sys.path.append(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from src import config
from sentence_transformers import SentenceTransformer
from flashrank import Ranker

def download_models():
    print("Downloading Embedding Model...")
    try:
        # This will download the model to the default hugginface cache or whereever it goes
        model = SentenceTransformer(config.EMBEDDING_MODEL_NAME, trust_remote_code=True)
        print(f"Embedding Model '{config.EMBEDDING_MODEL_NAME}' downloaded successfully.")
    except Exception as e:
        print(f"Error downloading embedding model: {e}")
        sys.exit(1)

    print("Downloading Rerank Model...")
    try:
        # FlashRank Ranker downloads the model during init
        ranker = Ranker(model_name=config.RERANK_MODEL_NAME, cache_dir=config.CACHE_DIR)
        print(f"Rerank Model '{config.RERANK_MODEL_NAME}' downloaded successfully to {config.CACHE_DIR}.")
    except Exception as e:
        print(f"Error downloading rerank model: {e}")
        sys.exit(1)

if __name__ == "__main__":
    download_models()
