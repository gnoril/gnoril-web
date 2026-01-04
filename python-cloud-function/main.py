
import functions_framework
from flask import jsonify, make_response
from src.rag import rag_engine
import threading
import sys

print("[MAIN] Starting main.py module load", file=sys.stderr, flush=True)

# Initialize the RAG engine in background (non-blocking cold start)
def initialize_in_background():
    print("[INIT_THREAD] Background initialization thread started", file=sys.stderr, flush=True)
    try:
        print("[INIT_THREAD] Calling rag_engine.initialize()", file=sys.stderr, flush=True)
        rag_engine.initialize()
        print("[INIT_THREAD] RAG engine initialized successfully", file=sys.stderr, flush=True)
    except Exception as e:
        print(f"[INIT_THREAD] ERROR: Failed to initialize RAG engine on cold start: {e}", file=sys.stderr, flush=True)
        import traceback
        traceback.print_exc(file=sys.stderr)

# Start initialization in background thread so server can start immediately
print("[MAIN] Starting background initialization thread", file=sys.stderr, flush=True)
init_thread = threading.Thread(target=initialize_in_background, daemon=True)
init_thread.start()
print("[MAIN] Background thread started, continuing with module load", file=sys.stderr, flush=True)

@functions_framework.http
def rag_chat(request):
    """
    HTTP Cloud Function.
    Expected JSON body:
    {
        "query": "user question",
        "context": "optional user context (chapter, highlights, etc.)"
    }
    """
    print(f"[RAG_CHAT] Request received: method={request.method}", file=sys.stderr, flush=True)
    
    # CORS headers for all responses
    cors_headers = {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'POST, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type',
        'Access-Control-Max-Age': '3600'
    }
    
    # Handle CORS preflight request
    if request.method == 'OPTIONS':
        print("[RAG_CHAT] Handling OPTIONS preflight request", file=sys.stderr, flush=True)
        response = make_response('', 204)
        response.headers.update(cors_headers)
        return response

    try:
        print("[RAG_CHAT] Parsing JSON request", file=sys.stderr, flush=True)
        request_json = request.get_json(silent=True)
        print(f"[RAG_CHAT] Parsed JSON: {request_json}", file=sys.stderr, flush=True)
        
        if not request_json or 'query' not in request_json:
            print("[RAG_CHAT] ERROR: Missing 'query' in request body", file=sys.stderr, flush=True)
            response = make_response(jsonify({"error": "Missing 'query' in request body"}), 400)
            response.headers.update(cors_headers)
            return response

        query = request_json['query']
        user_context = request_json.get('context')
        print(f"[RAG_CHAT] Query: '{query}', Context: {user_context}", file=sys.stderr, flush=True)

        # 1. Retrieve (will wait for initialization if in progress)
        print("[RAG_CHAT] Calling rag_engine.retrieve()", file=sys.stderr, flush=True)
        retrieved_passages = rag_engine.retrieve(query)
        print(f"[RAG_CHAT] Retrieved {len(retrieved_passages)} passages", file=sys.stderr, flush=True)
        
        # 2. Generate
        print("[RAG_CHAT] Calling rag_engine.generate_answer()", file=sys.stderr, flush=True)
        answer = rag_engine.generate_answer(query, retrieved_passages, user_context)
        print(f"[RAG_CHAT] Generated answer (length: {len(answer) if answer else 0})", file=sys.stderr, flush=True)

        response = make_response(jsonify({
            "answer": answer,
            "sources": retrieved_passages
        }), 200)
        response.headers.update(cors_headers)
        print("[RAG_CHAT] Returning successful response", file=sys.stderr, flush=True)
        return response

    except Exception as e:
        print(f"[RAG_CHAT] ERROR processing request: {e}", file=sys.stderr, flush=True)
        import traceback
        traceback.print_exc(file=sys.stderr)
        response = make_response(jsonify({"error": str(e)}), 500)
        response.headers.update(cors_headers)
        return response
