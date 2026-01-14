import os
import grpc
import logging
import sys

# Add generated code path to sys.path to allow imports within generated files
sys.path.append(os.path.join(os.path.dirname(__file__), 'generated'))

from src.generated import gnoril_pb2
from src.generated import gnoril_pb2_grpc

from google import genai
import pypdf
import ebooklib
from ebooklib import epub
from bs4 import BeautifulSoup

# Coordinate-aware parsing
from src.sentence_extractor import extract_sentences, save_enriched_data
from src.structure_generator import generate_structure, generate_chapter_summaries
from src.chunker import chunk_document
from src.graph_builder import build_sentgraph
from src.graph_streamer import notify_cpp_indexer
from src.cost_tracker import CostTracker
from src.gcs_download import download_file_if_needed
import asyncio

logger = logging.getLogger(__name__)

def extract_text_from_pdf(file_path):
    text = ""
    try:
        reader = pypdf.PdfReader(file_path)
        for page in reader.pages:
            text += page.extract_text() + "\n"
    except Exception as e:
        logger.error(f"Error extracting text from PDF: {e}")
        raise
    return text

def extract_text_from_epub(file_path):
    text = ""
    try:
        book = epub.read_epub(file_path)
        for item in book.get_items():
            if item.get_type() == ebooklib.ITEM_DOCUMENT:
                soup = BeautifulSoup(item.get_body_content(), 'html.parser')
                text += soup.get_text() + "\n"
    except Exception as e:
        logger.error(f"Error extracting text from EPUB: {e}")
        raise
    return text

def count_tokens(text):
    try:
        client = genai.Client(api_key=os.environ.get("GEMINI_API_KEY"))
        result = client.models.count_tokens(
            model="gemini-flash-lite-latest", 
            contents=text
        )
        return result.total_tokens
    except Exception as e:
        logger.error(f"Error counting tokens: {e}")
        # Fallback approximation: ~4 chars per token
        return len(text) // 4

from src.grpc_auth import create_authenticated_channel

def process_job(job_id):
    """
    Connects to Data Layer, fetches job details, processes the file, and creates the book.
    """
    data_layer_addr = os.environ.get("DATA_LAYER_ADDR", "data-layer:50051")
    logger.info(f"Connecting to Data Layer at {data_layer_addr}...")
    
    # Establish connection to Data Layer with authentication
    channel = create_authenticated_channel(data_layer_addr)
    client = gnoril_pb2_grpc.DataLayerServiceStub(channel)
    
    try:
        logger.info(f"Fetching job details for job {job_id}...")
        job = client.GetProcessingJob(gnoril_pb2.GetProcessingJobRequest(id=job_id))
        logger.info(f"Processing job for file: {job.title} (Job ID: {job.id})")
        
        # Update status to processing
        client.UpdateProcessingJobStatus(gnoril_pb2.UpdateProcessingJobStatusRequest(
            id=job_id,
            status="processing"
        ))

        # --- Processing Logic ---
        try:
            file_path = download_file_if_needed(job.file_url)
            logger.info(f"File ready for processing: {file_path}")
        except FileNotFoundError as e:
            error_msg = str(e)
            logger.error(error_msg)
            client.UpdateProcessingJobStatus(gnoril_pb2.UpdateProcessingJobStatusRequest(
                id=job_id,
                status="failed",
                error_message=error_msg
            ))
            return
        except Exception as e:
            error_msg = f"Failed to download file: {str(e)}"
            logger.error(error_msg)
            client.UpdateProcessingJobStatus(gnoril_pb2.UpdateProcessingJobStatusRequest(
                id=job_id,
                status="failed",
                error_message=error_msg
            ))
            return

        logger.info(f"Starting processing for file: {file_path} (Type: {job.file_type})")
        
        extracted_text = ""
        if job.file_type.lower() == "pdf" or file_path.lower().endswith(".pdf"):
             extracted_text = extract_text_from_pdf(file_path)
        elif job.file_type.lower() == "epub" or file_path.lower().endswith(".epub"):
             extracted_text = extract_text_from_epub(file_path)
        else:
             logger.warning(f"Unsupported file type for text stripping: {job.file_type}")
             extracted_text = "Unsupported file type"

        token_count = 0
        if extracted_text and extracted_text != "Unsupported file type":
             logger.info(f"Extracted text length: {len(extracted_text)} chars")
             token_count = count_tokens(extracted_text)
             logger.info(f"Token Count for {job.title} (ID: {job.id}): {token_count}")
        else:
             logger.info("No text extracted, skipping token counting.")
        
        # Check User Quota and Update Usage
        try:
            logger.info(f"Checking token quota for user {job.user_id}...")
            user = client.GetUser(gnoril_pb2.GetUserRequest(id=job.user_id))
            
            current_usage = user.used_tokens
            allowed = user.allowed_tokens
            
            # Simple quota check: if allowed is > 0, enforce it. If 0/negative, maybe treat as unlimited?
            # Or assume 0 is default state (new user) and might need initial allocation.
            # For this implementation, we enforce strictly: usage + required <= allowed.
            
            if current_usage + token_count > allowed:
                error_msg = f"Token quota exceeded. Used: {current_usage}, Request: {token_count}, Allowed: {allowed}"
                logger.error(error_msg)
                client.UpdateProcessingJobStatus(gnoril_pb2.UpdateProcessingJobStatusRequest(
                    id=job_id,
                    status="failed",
                    error_message=error_msg
                ))
                return

            # Update usage
            logger.info(f"Quota valid. Adding {token_count} tokens to user {job.user_id}...")
            client.AddUserTokens(gnoril_pb2.AddUserTokensRequest(
                id=job.user_id,
                tokens=token_count
            ))

        except grpc.RpcError as e:
            logger.error(f"Failed to verify/update token quota: {e}")
            raise e
        
        # --- Enrichment: Coordinate-aware parsing ---
        enriched_data_url = None
        cost_tracker = CostTracker()  # Track LLM costs per activity
        try:
            logger.info("Starting coordinate-aware sentence extraction...")
            sentences = extract_sentences(file_path)
            logger.info(f"Extracted {len(sentences)} sentences with coordinates")
            
            # Generate structure/TOC
            logger.info("Generating document structure...")
            skeleton = generate_structure(sentences, file_path, use_llm_fallback=True)
            logger.info(f"Generated TOC with {len(skeleton.toc)} entries")
            
            # Generate chapter summaries
            logger.info("Generating chapter summaries...")
            chapter_summaries = generate_chapter_summaries(sentences, skeleton.toc, cost_tracker=cost_tracker)
            logger.info(f"Generated {len(chapter_summaries)} chapter summaries")
            logger.info(f"LLM cost tracking: {cost_tracker}")
            
            # Save enriched data to JSON file alongside book
            enriched_path = file_path.rsplit('.', 1)[0] + '_enriched.json'
            save_enriched_data(sentences, enriched_path, chapters=chapter_summaries)
            
            # Convert to URL path for storage
            if enriched_path.startswith('/app'):
                enriched_data_url = enriched_path.replace('/app', '')
            else:
                enriched_data_url = enriched_path
            
            logger.info(f"Enriched data saved: {enriched_data_url}")
            
            # --- Late Chunking at Sentence Level: Embed with full context ---
            logger.info("Generating sentence embeddings (Late Chunking at Sentence Level)...")
            num_sentence_embeddings = chunk_document(
                enriched_json_path=enriched_path,
                model_name="jinaai/jina-embeddings-v2-small-en"
            )
            logger.info(f"Generated {num_sentence_embeddings} sentence embeddings with full-context")
            
            # --- Build SentGraph Knowledge Graph ---
            logger.info("Building SentGraph knowledge graph...")
            built_graph = None
            try:
                built_graph = asyncio.run(build_sentgraph(
                    enriched_json_path=enriched_path,
                    cost_tracker=cost_tracker
                ))
                logger.info(f"SentGraph built: {built_graph.number_of_nodes()} nodes, {built_graph.number_of_edges()} edges")
            except Exception as graph_err:
                logger.warning(f"Graph building failed (non-fatal): {graph_err}")
            
        except Exception as e:
            logger.warning(f"Enrichment failed (non-fatal): {e}")
            # Continue processing even if enrichment fails
        
        # Create Book Record
        logger.info("Creating Book record in Data Layer...")
        create_book_req = gnoril_pb2.CreateBookRequest(
            user_id=job.user_id,
            title=job.title,
            author=job.author,
            file_url=job.file_url,
            file_type=job.file_type
        )
        # TODO: Store enriched_data_url in Book model when proto is updated
        
        book = client.CreateBook(create_book_req)
        logger.info(f"Book created successfully: {book.id}")
        
        # --- Notify C++ Indexer (Optional) ---
        cpp_indexer_addr = os.environ.get("CPP_INDEXER_ADDR")
        if cpp_indexer_addr and built_graph:
            # Compute paths for graph and embeddings
            graph_path = enriched_path.rsplit('.', 1)[0].replace('_enriched', '') + '_graph.json'
            emb_path = enriched_path.rsplit('.', 1)[0].replace('_enriched', '') + '_sentence_embeddings.npy'
            
            # Helper to check if we should use GCS or local paths
            # In production (Cloud Run), we MUST use GCS because volumes aren't shared between services
            gcs_bucket = os.environ.get("GCS_BUCKET_NAME")
            use_gcs = bool(gcs_bucket)
            
            final_graph_path = graph_path
            final_emb_path = emb_path
            
            if use_gcs:
                from src.gcs_uploader import upload_to_gcs
                
                # Upload structure: uploads/{book_id}/filename
                # This matches what we might expect, or we can use the same structure indexer uses
                # Let's use: uploads/{book_id}/...
                
                
                graph_blob = f"uploads/{book.id}/{os.path.basename(graph_path)}"
                emb_blob = f"uploads/{book.id}/{os.path.basename(emb_path)}"
                enriched_blob = f"uploads/{book.id}/{os.path.basename(enriched_path)}"
                
                logger.info("Uploading index artifacts to GCS for distributed indexing...")
                gcs_graph_uri = upload_to_gcs(graph_path, gcs_bucket, graph_blob)
                gcs_emb_uri = upload_to_gcs(emb_path, gcs_bucket, emb_blob)
                gcs_enriched_uri = upload_to_gcs(enriched_path, gcs_bucket, enriched_blob)
                
                # Update enriched_data_url to point to GCS or at least log it
                if gcs_enriched_uri:
                    logger.info(f"Enriched data uploaded to: {gcs_enriched_uri}")
                
                if gcs_graph_uri and gcs_emb_uri:
                    final_graph_path = gcs_graph_uri
                    final_emb_path = gcs_emb_uri
                else:
                    logger.warning("GCS upload failed, falling back to local paths (will fail if not sharing disk)")
            
            logger.info(f"Notifying C++ indexer at {cpp_indexer_addr}...")
            try:
                notify_cpp_indexer(
                    book_id=book.id,
                    title=job.title,
                    user_id=job.user_id,
                    graph_path=final_graph_path,
                    embeddings_path=final_emb_path,
                    cpp_addr=cpp_indexer_addr,
                    total_nodes=built_graph.number_of_nodes(),
                    total_edges=built_graph.number_of_edges(),
                )
            except Exception as index_err:
                logger.warning(f"Graph indexing notification failed (non-fatal): {index_err}")
        
        # Update Job Status to completed with token count and cost breakdown
        update_req = gnoril_pb2.UpdateProcessingJobStatusRequest(
            id=job_id,
            status="completed",
            book_id=book.id,
            tokens_used=token_count
        )
        # Add cost breakdown if available
        if cost_tracker and cost_tracker.activities:
            update_req.cost_breakdown_json = cost_tracker.to_json()
            logger.info(f"LLM cost breakdown: ${cost_tracker.get_total_cost():.4f}")
        
        client.UpdateProcessingJobStatus(update_req)
        logger.info(f"Job {job_id} completed. Tokens used: {token_count}")
        # ------------------------
        
    except grpc.RpcError as e:
        logger.error(f"gRPC Error while processing job: {e.details()}")
        try:
             client.UpdateProcessingJobStatus(gnoril_pb2.UpdateProcessingJobStatusRequest(
                id=job_id,
                status="failed",
                error_message=f"gRPC Error: {e.details()}"
             ))
        except:
            pass # Best effort
        raise
    except Exception as e:
        logger.error(f"Unexpected error: {e}")
        try:
             client.UpdateProcessingJobStatus(gnoril_pb2.UpdateProcessingJobStatusRequest(
                id=job_id,
                status="failed",
                error_message=f"Internal Error: {str(e)}"
             ))
        except:
            pass
        raise
