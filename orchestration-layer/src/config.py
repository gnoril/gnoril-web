import os
from dotenv import load_dotenv

load_dotenv()

class Config:
    PORT = int(os.getenv("PORT", "50053"))
    GEMINI_API_KEY = os.getenv("GEMINI_API_KEY")
    RETRIEVAL_LAYER_ADDR = os.getenv("RETRIEVAL_LAYER_ADDR", "retrieval-layer:50053")  # Read-only search service
    DATA_LAYER_ADDR = os.getenv("DATA_LAYER_ADDR", "data-layer:50051")
    DATA_LAYER_INSECURE = os.getenv("DATA_LAYER_INSECURE", "false").lower() == "true"
    
    RETRIEVAL_LAYER_INSECURE = os.getenv("RETRIEVAL_LAYER_INSECURE", "false").lower() == "true"
    
    # Model configs
    EMBEDDING_MODEL = "jinaai/jina-embeddings-v2-small-en"
    CHAT_MODEL = "gemini-flash-lite-latest"
