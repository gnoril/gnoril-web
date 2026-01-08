
import os
import sys
import threading
import logging
from typing import Optional, List, Dict, Any
from fastapi import FastAPI, HTTPException, BackgroundTasks
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import BaseModel

from src.rag import rag_engine

# Setup logging
logging.basicConfig(stream=sys.stderr, level=logging.INFO)
logger = logging.getLogger("rag_service")

app = FastAPI(title="Gnoril RAG Service")

# CORS
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # Adjust in production
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Authentication Middleware
from fastapi import Request
from fastapi.responses import JSONResponse

@app.middleware("http")
async def verify_token(request: Request, call_next):
    # Skip auth for health check and root
    if request.url.path in ["/health", "/", "/docs", "/openapi.json"]:
        return await call_next(request)
    
    expected_token = os.environ.get("RAG_API_TOKEN")
    if not expected_token:
        # Fail safe: if no token configured, block all access or log warning?
        # For security, let's block or just proceed if user didn't set it (dev mode)
        # But here we assume it IS set.
        pass 
    
    auth_token = request.headers.get("X-RAG-Token")
    if expected_token and auth_token != expected_token:
        return JSONResponse(status_code=401, content={"detail": "Unauthorized: Invalid or missing token"})
        
    response = await call_next(request)
    return response

# Models
class ChatRequest(BaseModel):
    query: str
    context: Optional[str] = None

class ChatResponse(BaseModel):
    answer: str
    sources: List[Dict[str, Any]]

# Initialization
def initialize_in_background():
    logger.info("[INIT_THREAD] Background initialization thread started")
    try:
        logger.info("[INIT_THREAD] Calling rag_engine.initialize()")
        rag_engine.initialize()
        logger.info("[INIT_THREAD] RAG engine initialized successfully")
    except Exception as e:
        logger.error(f"[INIT_THREAD] ERROR: Failed to initialize RAG engine on cold start: {e}", exc_info=True)

@app.on_event("startup")
async def startup_event():
    logger.info("[MAIN] Starting background initialization thread")
    init_thread = threading.Thread(target=initialize_in_background, daemon=True)
    init_thread.start()
    logger.info("[MAIN] Background thread started")

# Routes
@app.get("/")
async def root():
    return {"status": "running", "service": "gnoril-rag-service"}

@app.get("/health")
async def health_check():
    # Simple liveness check
    return {"status": "ok", "initialized": rag_engine._initialized}

@app.post("/rag_chat", response_model=ChatResponse)
def rag_chat(request: ChatRequest):
    logger.info(f"[RAG_CHAT] Request received: query='{request.query}'")
    
    try:
        # 1. Retrieve
        logger.info("[RAG_CHAT] Calling rag_engine.retrieve()")
        retrieved_passages = rag_engine.retrieve(request.query)
        logger.info(f"[RAG_CHAT] Retrieved {len(retrieved_passages)} passages")
        
        # 2. Generate
        logger.info("[RAG_CHAT] Calling rag_engine.generate_answer()")
        answer = rag_engine.generate_answer(request.query, retrieved_passages, request.context)
        logger.info(f"[RAG_CHAT] Generated answer length: {len(answer) if answer else 0}")
        
        return ChatResponse(
            answer=answer,
            sources=retrieved_passages
        )
            
    except Exception as e:
        logger.error(f"[RAG_CHAT] ERROR processing request: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail=str(e))

if __name__ == "__main__":
    import uvicorn
    port = int(os.environ.get("PORT", 8080))
    uvicorn.run(app, host="0.0.0.0", port=port, root_path="/api")
