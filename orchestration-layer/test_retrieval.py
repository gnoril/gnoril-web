#!/usr/bin/env python3
"""Verify Index Layer (Python) Functionality"""
import grpc
import sys
import json
sys.path.insert(0, '/app/src')
sys.path.insert(0, '/app/src/generated')
import gnoril_pb2
import gnoril_pb2_grpc
from fastembed import TextEmbedding

BOOK_ID = 'c4a5b515-a812-4c41-92f1-63b48d5f7f97'
USER_ID = 'd7776f1a-d0ca-4a94-a7c5-712e6e26569c'

print(f"Connecting to index-layer:50053...")
channel = grpc.insecure_channel('index-layer:50053')
stub = gnoril_pb2_grpc.GraphSearchServiceStub(channel)

# 1. Test GetBookTOC
print("\n[Testing GetBookTOC]")
try:
    toc_req = gnoril_pb2.GetBookTOCRequest(id=BOOK_ID)
    toc_resp = stub.GetBookTOC(toc_req)
    if toc_resp.toc_json:
        print(f"✅ Success! TOC length: {len(toc_resp.toc_json)} bytes")
    else:
        print("⚠️  Empty TOC")
except Exception as e:
    print(f"❌ Failed: {e}")

# 2. Test GetChapterSummaries
print("\n[Testing GetChapterSummaries]")
try:
    summ_req = gnoril_pb2.GetChapterSummariesRequest(book_id=BOOK_ID)
    summ_resp = stub.GetChapterSummaries(summ_req)
    print(f"✅ Success! Found {len(summ_resp.summaries)} summaries")
    if summ_resp.summaries:
        print(f"   First summary: {summ_resp.summaries[0].chapter_name}")
except Exception as e:
    print(f"❌ Failed: {e}")

# 3. Test SearchGraph
print("\n[Testing SearchGraph]")
print("Loading embedding model...")
model = TextEmbedding('jinaai/jina-embeddings-v2-small-en')
query = 'sampath'
embeddings = list(model.embed([query]))
query_vector = embeddings[0].tolist()

print(f'Query: {query}')
try:
    request = gnoril_pb2.SearchGraphRequest(
        book_id=BOOK_ID,
        user_id=USER_ID,
        query_vector=query_vector,
        top_k=5,
        graph_hops=1
    )
    response = stub.SearchGraph(request)
    print(f'✅ Success! Found {len(response.nodes)} nodes:')
    for node in response.nodes:
        print(f'  - {node.id}: score={node.score:.4f}')
except Exception as e:
    print(f"❌ Failed: {e}")
