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

def process_job(job_id):
    """
    Connects to Data Layer, fetches job details, processes the file, and creates the book.
    """
    data_layer_addr = os.environ.get("DATA_LAYER_ADDR", "data-layer:50051")
    logger.info(f"Connecting to Data Layer at {data_layer_addr}...")
    
    # Establish connection to Data Layer
    channel = grpc.insecure_channel(data_layer_addr)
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
        file_path = job.file_url
        if file_path.startswith("/uploads"):
            # Local setup: map /uploads -> /app/uploads
            file_path = f"/app{file_path}"
        
        logger.info(f"Resolved file path: {file_path}")
        
        if not os.path.exists(file_path) and not file_path.startswith("http"):
             error_msg = f"File not found locally: {file_path}"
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
        
        # Create Book Record
        logger.info("Creating Book record in Data Layer...")
        create_book_req = gnoril_pb2.CreateBookRequest(
            user_id=job.user_id,
            title=job.title,
            author=job.author,
            file_url=job.file_url,
            file_type=job.file_type
        )
        # TODO: If we want to store token count, we might need to update the Book model/proto.
        # But for now, user just asked to LOG it.
        
        book = client.CreateBook(create_book_req)
        logger.info(f"Book created successfully: {book.id}")
        
        # Update Job Status to completed
        client.UpdateProcessingJobStatus(gnoril_pb2.UpdateProcessingJobStatusRequest(
            id=job_id,
            status="completed",
            book_id=book.id
        ))
        logger.info(f"Job {job_id} completed.")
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
