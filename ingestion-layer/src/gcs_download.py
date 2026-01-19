import os
import tempfile
import logging
from urllib.parse import urlparse
from google.cloud import storage

logger = logging.getLogger(__name__)

def download_file_if_needed(file_url):
    """
    Downloads a file from GCS if it's a GCS URL, otherwise returns the local path.
    
    Args:
        file_url: The file URL (can be GCS URL, HTTP URL, or local path)
    
    Returns:
        str: Local file path to the downloaded or existing file
    """
    # Local development: /uploads paths
    if file_url.startswith("/uploads"):
        local_path = f"/app{file_url}"
        if os.path.exists(local_path):
            logger.info(f"Using local file: {local_path}")
            return local_path
    
    # Check if it's a GCS URL
    if file_url.startswith("https://storage.googleapis.com/") or file_url.startswith("gs://"):
        logger.info(f"Downloading file from GCS: {file_url}")
        return download_from_gcs(file_url)
    
    # If it's a local path that exists, use it
    if os.path.exists(file_url):
        logger.info(f"Using existing local file: {file_url}")
        return file_url
    
    raise FileNotFoundError(f"File not found: {file_url}")

def download_from_gcs(gcs_url):
    """
    Downloads a file from Google Cloud Storage to a temporary location.
    
    Args:
        gcs_url: GCS URL (gs://bucket/path or https://storage.googleapis.com/bucket/path)
    
    Returns:
        str: Path to the downloaded temporary file
    """
    # Parse the GCS URL
    if gcs_url.startswith("gs://"):
        # Format: gs://bucket-name/path/to/file.pdf
        parts = gcs_url[5:].split("/", 1)
        bucket_name = parts[0]
        blob_name = parts[1] if len(parts) > 1 else ""
    else:
        # Format: https://storage.googleapis.com/bucket-name/path/to/file.pdf
        parsed = urlparse(gcs_url)
        path_parts = parsed.path.lstrip("/").split("/", 1)
        bucket_name = path_parts[0]
        blob_name = path_parts[1] if len(path_parts) > 1 else ""
    
    logger.info(f"Downloading from bucket: {bucket_name}, blob: {blob_name}")
    
    # Initialize GCS client
    storage_client = storage.Client()
    bucket = storage_client.bucket(bucket_name)
    blob = bucket.blob(blob_name)
    
    # Create a temporary file with the same extension
    file_extension = os.path.splitext(blob_name)[1]
    temp_file = tempfile.NamedTemporaryFile(delete=False, suffix=file_extension)
    temp_path = temp_file.name
    temp_file.close()
    
    # Download the file
    blob.download_to_filename(temp_path)
    logger.info(f"Downloaded to temporary file: {temp_path}")
    
    return temp_path
