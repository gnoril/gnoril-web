#!/usr/bin/env python3
"""Index a book and then search it."""
import grpc
import sys
import json
import os
sys.path.insert(0, '/app/src')
sys.path.insert(0, '/app/src/generated')
import gnoril_pb2
import gnoril_pb2_grpc
from fastembed import TextEmbedding

# Configuration
USER_ID = "353458354418941959"
BOOK_ID = "1769356031002471033"
CHUNKS_PATH = f"/app/uploads/{USER_ID}/{BOOK_ID}_vision-encoder-survey_chunks.json"
EMBEDDINGS_PATH = f"/app/uploads/{USER_ID}/{BOOK_ID}_vision-encoder-survey_chunk_embeddings.npy"

QUERY = "vision encoders"

print(f"Connecting to index-layer (Python)...")
idx_channel = grpc.insecure_channel('index-layer:50052')
search_channel = grpc.insecure_channel('index-layer:50053')

idx_stub = gnoril_pb2_grpc.GraphIndexingServiceStub(idx_channel)
search_stub = gnoril_pb2_grpc.GraphSearchServiceStub(search_channel)

# 1. Index Graph
print(f"\n[1] Indexing Book: {BOOK_ID}")
try:
    # We skip reading the file locally since orchestration-layer doesn't mount uploads
    num_chunks = 100 
        
    req = gnoril_pb2.IndexGraphRequest(
        book_id=BOOK_ID,
        user_id=USER_ID,
        title="Vision Encoders Survey",
        graph_path=CHUNKS_PATH,
        embeddings_path=EMBEDDINGS_PATH,
        total_nodes=num_chunks,
        total_edges=0,
        vector_dimension=512
    )
    
    resp = idx_stub.IndexGraph(req)
    if resp.success:
        print(f"✅ Indexing Success! Indexed {resp.nodes_indexed} chunks.")
    else:
        print(f"❌ Indexing Failed: {resp.error_message}")
        sys.exit(1)

except Exception as e:
    print(f"❌ RPC Failed: {e}")
    sys.exit(1)


# 2. Search Graph
print(f"\n[2] Searching for: '{QUERY}'")
try:
    print("Loading embedding model...")
    model = TextEmbedding('jinaai/jina-embeddings-v2-small-en')
    embeddings = list(model.embed([QUERY]))
    query_vector = embeddings[0].tolist()

    req = gnoril_pb2.SearchGraphRequest(
        book_id=BOOK_ID,
        user_id=USER_ID,
        query_vector=query_vector,
        top_k=3,
        graph_hops=0
    )
    
    resp = search_stub.SearchGraph(req)
    print(f"✅ Search Success! Found {len(resp.nodes)} nodes.")
    for node in resp.nodes:
        print(f"  - {node.id} (score={node.score:.4f})")
        # print snippet
        meta = json.loads(node.metadata_json)
        text = meta.get('text', '')[:100].replace('\n', ' ')
        print(f"    Text: {text}...")

except Exception as e:
    print(f"❌ Search Failed: {e}")


# 3. Test Metadata (TOC/Summaries)
print(f"\n[3] Testing Metadata Access")
try:
    toc_resp = search_stub.GetBookTOC(gnoril_pb2.GetBookTOCRequest(id=BOOK_ID))
    print(f"TOC Length: {len(toc_resp.toc_json)} bytes")
    
    # Check if we have summaries
    summ_resp = search_stub.GetChapterSummaries(gnoril_pb2.GetChapterSummariesRequest(book_id=BOOK_ID))
    print(f"Summaries: {len(summ_resp.summaries)}")

except Exception as e:
    print(f"❌ Metadata Test Failed: {e}")
