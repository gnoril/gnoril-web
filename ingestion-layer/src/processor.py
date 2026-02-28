import os
import grpc
import logging
import sys

# Add generated code path to sys.path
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
from src.cost_tracker import CostTracker
from src.gcs_download import download_file_if_needed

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
        return len(text) // 4

from src.grpc_auth import create_authenticated_channel

def process_job(job_id):
    """
    Process a book: extract, chunk, embed, and upload to GCS.
    """
    data_layer_addr = os.environ.get("DATA_LAYER_ADDR", "data-layer:50051")
    logger.info(f"Connecting to Data Layer at {data_layer_addr}...")
    
    channel = create_authenticated_channel(data_layer_addr)
    client = gnoril_pb2_grpc.DataLayerServiceStub(channel)
    
    def update_progress(stage: str, percent: int, message: str):
        """Helper to update job progress"""
        try:
            client.UpdateProcessingJobProgress(gnoril_pb2.UpdateProcessingJobProgressRequest(
                id=job_id, stage=stage, progress_percent=percent, message=message
            ))
            logger.info(f"Progress: [{stage}] {percent}% - {message}")
        except Exception as e:
            logger.warning(f"Failed to update progress: {e}")
    
    try:
        logger.info(f"Fetching job details for job {job_id}...")
        job = client.GetProcessingJob(gnoril_pb2.GetProcessingJobRequest(id=job_id))
        logger.info(f"Processing job for file: {job.title} (Job ID: {job.id})")
        
        # Update status to processing
        client.UpdateProcessingJobStatus(gnoril_pb2.UpdateProcessingJobStatusRequest(
            id=job_id, status="processing"
        ))
        update_progress("downloading", 5, "Downloading file...")

        # Download file
        try:
            file_path = download_file_if_needed(job.file_url)
            logger.info(f"File ready for processing: {file_path}")
            update_progress("extracting", 10, "Extracting text...")
        except Exception as e:
            error_msg = f"Failed to download file: {str(e)}"
            logger.error(error_msg)
            client.UpdateProcessingJobStatus(gnoril_pb2.UpdateProcessingJobStatusRequest(
                id=job_id, status="failed", error_message=error_msg
            ))
            return

        logger.info(f"Starting processing for file: {file_path} (Type: {job.file_type})")
        
        # Extract text
        extracted_text = ""
        if job.file_type.lower() == "pdf" or file_path.lower().endswith(".pdf"):
            extracted_text = extract_text_from_pdf(file_path)
        elif job.file_type.lower() == "epub" or file_path.lower().endswith(".epub"):
            extracted_text = extract_text_from_epub(file_path)
        else:
            logger.warning(f"Unsupported file type: {job.file_type}")
            extracted_text = "Unsupported file type"

        # Count tokens and check quota
        update_progress("counting_tokens", 15, "Counting tokens and checking quota...")
        token_count = 0
        if extracted_text and extracted_text != "Unsupported file type":
            logger.info(f"Extracted text length: {len(extracted_text)} chars")
            token_count = count_tokens(extracted_text)
            logger.info(f"Token Count: {token_count}")
        
        try:
            logger.info(f"Checking token quota for user {job.user_id}...")
            user = client.GetUser(gnoril_pb2.GetUserRequest(id=job.user_id))

            if user.used_tokens + token_count > user.allowed_tokens:
                error_msg = f"Token quota exceeded. Used: {user.used_tokens}, Request: {token_count}, Allowed: {user.allowed_tokens}"
                logger.error(error_msg)
                client.UpdateProcessingJobStatus(gnoril_pb2.UpdateProcessingJobStatusRequest(
                    id=job_id, status="failed", error_message=error_msg
                ))
                return

            logger.info(f"Quota valid. Adding {token_count} tokens...")
            client.AddUserTokens(gnoril_pb2.AddUserTokensRequest(
                id=job.user_id, tokens=token_count
            ))
        except grpc.RpcError as e:
            if e.code() == grpc.StatusCode.NOT_FOUND:
                # User record not found for this Kratos identity ID. This can happen
                # when a social login (e.g. Google) creates a new Kratos identity for
                # an email that was previously registered with a password — the new ID
                # has no row in the data-layer yet. Log a warning and skip quota
                # enforcement so the job can complete. The Kratos account-linking
                # config change will prevent this from happening for new logins.
                logger.warning(
                    f"User record not found for id={job.user_id} during quota check "
                    f"(likely a social-login identity mismatch). Skipping quota enforcement."
                )
            else:
                logger.error(f"Failed to verify token quota: {e}")
                raise e
        
        # --- Enrichment & Chunking ---
        cost_tracker = CostTracker()
        num_chunks = 0
        skeleton = None
        
        try:
            # 1. Extract sentences with coordinates
            update_progress("enriching", 25, "Extracting sentences with coordinates...")
            logger.info("Extracting sentences with coordinates...")
            sentences = extract_sentences(file_path)
            logger.info(f"Extracted {len(sentences)} sentences")
            
            # 2. Generate structure/TOC
            update_progress("structuring", 40, "Generating document structure...")
            logger.info("Generating document structure...")
            skeleton = generate_structure(sentences, file_path, use_llm_fallback=True)
            logger.info(f"Generated TOC with {len(skeleton.toc)} entries")
            
            # 3. Generate chapter summaries
            update_progress("summarizing", 55, "Generating chapter summaries...")
            logger.info("Generating chapter summaries...")
            chapter_summaries = generate_chapter_summaries(
                sentences, skeleton.toc, cost_tracker=cost_tracker
            )
            logger.info(f"Generated {len(chapter_summaries)} chapter summaries")
            
            # 4. Save enriched data
            enriched_path = file_path.rsplit('.', 1)[0] + '_enriched.json'
            save_enriched_data(
                sentences, 
                enriched_path, 
                chapters=chapter_summaries, 
                toc=skeleton.toc,
                metadata={"title": job.title, "author": job.author}
            )
            logger.info(f"Enriched data saved: {enriched_path}")
            
            # 5. Create chunks and embeddings
            update_progress("chunking", 70, "Creating chunks and embeddings...")
            logger.info("Creating chunks and embeddings...")
            num_chunks = chunk_document(
                enriched_json_path=enriched_path,
                model_name="jinaai/jina-embeddings-v2-small-en",
                target_chars=800
            )
            logger.info(f"Created {num_chunks} chunks with embeddings")
            
        except Exception as e:
            logger.warning(f"Enrichment failed (non-fatal): {e}")
        
        # Create Book Record
        logger.info("Creating Book record in Data Layer...")
        
        # Use cover image URL from the job (passed through from initial upload)
        cover_image_url = job.cover_image_url if job.cover_image_url else ""
        if cover_image_url:
            logger.info(f"Using cover URL from job: {cover_image_url}")
        
        # Serialize TOC
        import json
        from dataclasses import asdict
        toc_json = "[]"
        if skeleton and skeleton.toc:
            try:
                toc_dicts = [asdict(entry) for entry in skeleton.toc]
                toc_json = json.dumps(toc_dicts)
                logger.info(f"Serialized TOC with {len(toc_dicts)} entries")
            except Exception as e:
                logger.warning(f"Failed to serialize TOC: {e}")

        book = client.CreateBook(gnoril_pb2.CreateBookRequest(
            user_id=job.user_id,
            title=job.title,
            author=job.author,
            file_url=job.file_url,
            file_type=job.file_type,
            cover_image_url=cover_image_url,
            toc_json=toc_json
        ))
        logger.info(f"Book created successfully: {book.id}")
        
        # --- Upload to GCS ---
        gcs_bucket = os.environ.get("GCS_BUCKET_NAME")
        if gcs_bucket and num_chunks > 0:
            update_progress("uploading", 85, "Uploading artifacts to GCS...")
            from src.gcs_uploader import upload_to_gcs
            
            base_path = file_path.rsplit('.', 1)[0]
            chunks_path = base_path + '_chunks.json'
            embeddings_path = base_path + '_chunk_embeddings.npy'
            enriched_path = base_path + '_enriched.json'
            
            # Upload with proper naming
            logger.info("Uploading artifacts to GCS...")
            upload_to_gcs(chunks_path, gcs_bucket, 
                         f"uploads/{job.user_id}/{book.id}/{book.id}_chunks.json")
            upload_to_gcs(embeddings_path, gcs_bucket,
                         f"uploads/{job.user_id}/{book.id}/{book.id}_chunk_embeddings.npy")
            upload_to_gcs(enriched_path, gcs_bucket,
                         f"uploads/{job.user_id}/{book.id}/{book.id}_enriched.json")
            
            logger.info("GCS upload complete")
        else:
             logger.info("GCS disabled, skipping upload (relying on local volume mount)")
        
        # --- Notify Index Layer ---
        index_layer_addr = os.environ.get("INDEX_LAYER_ADDR")
        if index_layer_addr and num_chunks > 0:
            update_progress("indexing", 95, "Notifying index layer...")
            from src.vector_client import notify_vector_layer
            try:
                base_path = file_path.rsplit('.', 1)[0]
                
                # Determine paths based on environment
                if gcs_bucket:
                    chunks_path = f"gs://{gcs_bucket}/uploads/{job.user_id}/{book.id}/{book.id}_chunks.json"
                    embeddings_path = f"gs://{gcs_bucket}/uploads/{job.user_id}/{book.id}/{book.id}_chunk_embeddings.npy"
                else:
                    # Local paths for index-layer (which mounts /app/uploads)
                    # The file_path is like /app/uploads/<user_id>/<filename>
                    # We need to construct the relative path that index-layer sees.
                    # Index layer mounts ./uploads to /app/uploads
                    # So the path should be absolute: /app/uploads/<user_id>/...
                    
                    # Construct paths consistent with how they are saved locally
                    # Note: We rely on the fact that processor saves files to the same volume mounted by index-layer
                    # base_path is absolute: /app/uploads/<user_id>/<timestamp>_<filename_no_ext>
                    chunks_path = base_path + '_chunks.json'
                    embeddings_path = base_path + '_chunk_embeddings.npy' 
                    
                logger.info(f"Notifying index layer with paths: chunks={chunks_path}, embeddings={embeddings_path}")
                
                notify_vector_layer(
                    book_id=book.id,
                    user_id=job.user_id,
                    chunks_path=chunks_path,
                    embeddings_path=embeddings_path,
                    cpp_addr=index_layer_addr,
                    num_chunks=num_chunks
                )
                logger.info("Index Layer notified successfully")
            except Exception as e:
                logger.warning(f"Index Layer notification failed (non-fatal): {e}")
        
        # Complete job
        update_progress("completed", 100, "Processing complete!")
        update_req = gnoril_pb2.UpdateProcessingJobStatusRequest(
            id=job_id,
            status="completed",
            book_id=book.id,
            tokens_used=token_count
        )
        if cost_tracker and cost_tracker.activities:
            update_req.cost_breakdown_json = cost_tracker.to_json()
            logger.info(f"LLM cost: ${cost_tracker.get_total_cost():.4f}")
        
        client.UpdateProcessingJobStatus(update_req)
        logger.info(f"Job {job_id} completed. Tokens: {token_count}, Chunks: {num_chunks}")
        
    except grpc.RpcError as e:
        logger.error(f"gRPC Error: {e.details()}")
        try:
            client.UpdateProcessingJobStatus(gnoril_pb2.UpdateProcessingJobStatusRequest(
                id=job_id, status="failed", error_message=f"gRPC Error: {e.details()}"
            ))
        except:
            pass
        raise
    except Exception as e:
        logger.error(f"Unexpected error: {e}")
        try:
            client.UpdateProcessingJobStatus(gnoril_pb2.UpdateProcessingJobStatusRequest(
                id=job_id, status="failed", error_message=f"Internal Error: {str(e)}"
            ))
        except:
            pass
        raise
