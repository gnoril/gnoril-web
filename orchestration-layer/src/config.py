import os
from dotenv import load_dotenv

load_dotenv()

class Config:
    PORT = int(os.getenv("PORT", "50053"))
    LLM_API_KEY = os.getenv("LLM_API_KEY") or os.getenv("GROQ_API_KEY") or os.getenv("OPENAI_API_KEY") or os.getenv("GEMINI_API_KEY")
    LLM_BASE_URL = os.getenv("LLM_BASE_URL", "https://api.groq.com/openai/v1")
    RETRIEVAL_LAYER_ADDR = os.getenv("RETRIEVAL_LAYER_ADDR", "retrieval-layer:50053")  # Read-only search service
    DATA_LAYER_ADDR = os.getenv("DATA_LAYER_ADDR", "data-layer:50051")
    DATA_LAYER_INSECURE = os.getenv("DATA_LAYER_INSECURE", "false").lower() == "true"
    
    RETRIEVAL_LAYER_INSECURE = os.getenv("RETRIEVAL_LAYER_INSECURE", "false").lower() == "true"
    
    # Model configs
    EMBEDDING_MODEL = "jinaai/jina-embeddings-v2-small-en"
    CHAT_MODEL = os.getenv("CHAT_MODEL", "openai/gpt-oss-120b")
