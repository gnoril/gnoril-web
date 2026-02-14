import os
import logging
import tempfile
from google.cloud import storage

logger = logging.getLogger(__name__)

def download_if_gcs(path: str) -> str:
    """
    Checks if the path is a GCS URI (gs://bucket/key).
    If so, downloads the file to a temporary location and returns the local path.
    Otherwise, returns the original path.
    """
    if not path.startswith("gs://"):
        return path

    try:
        # Parse URI
        uri_parts = path[5:].split("/", 1)
        if len(uri_parts) != 2:
            raise ValueError(f"Invalid GCS URI: {path}")
        
        bucket_name, blob_name = uri_parts
        
        logger.info(f"Downloading from GCS: {path}")
        
        # Create temp file
        # We preserve the extension for file type detection if needed, though mostly JSON/NPY here
        ext = os.path.splitext(blob_name)[1]
        fd, temp_path = tempfile.mkstemp(suffix=ext)
        os.close(fd)
        
        # Download
        storage_client = storage.Client()
        bucket = storage_client.bucket(bucket_name)
        blob = bucket.blob(blob_name)
        blob.download_to_filename(temp_path)
        
        logger.info(f"Downloaded to temp file: {temp_path}")
        return temp_path
        
    except Exception as e:
        logger.error(f"Failed to download from GCS {path}: {e}")
        # Return original path so generic file open error can catch it later, 
        # or raise here. Raising here is safer to abort early.
        raise e

def upload_file_to_gcs(local_path: str, bucket_name: str, gcs_path: str) -> bool:
    """Upload a single file to GCS."""
    try:
        storage_client = storage.Client()
        bucket = storage_client.bucket(bucket_name)
        blob = bucket.blob(gcs_path)
        blob.upload_from_filename(local_path)
        logger.info(f"Uploaded {local_path} to gs://{bucket_name}/{gcs_path}")
        return True
    except Exception as e:
        logger.error(f"Failed to upload {local_path} to GCS: {e}")
        return False

def upload_dir_to_gcs(local_dir: str, bucket_name: str, gcs_prefix: str) -> bool:
    """Upload a directory recursively to GCS."""
    try:
        storage_client = storage.Client()
        bucket = storage_client.bucket(bucket_name)
        
        for root, dirs, files in os.walk(local_dir):
            for file in files:
                local_path = os.path.join(root, file)
                # Calculate relative path from local_dir
                rel_path = os.path.relpath(local_path, local_dir)
                # Construct GCS path
                gcs_path = os.path.join(gcs_prefix, rel_path).replace("\\", "/")
                
                blob = bucket.blob(gcs_path)
                blob.upload_from_filename(local_path)
        
        logger.info(f"Uploaded directory {local_dir} to gs://{bucket_name}/{gcs_prefix}")
        return True
    except Exception as e:
        logger.error(f"Failed to upload directory {local_dir} to GCS: {e}")
        return False

def download_file_from_gcs(bucket_name: str, gcs_path: str, local_path: str) -> bool:
    """Download a single file from GCS."""
    try:
        storage_client = storage.Client()
        bucket = storage_client.bucket(bucket_name)
        blob = bucket.blob(gcs_path)
        
        # Ensure dir exists
        os.makedirs(os.path.dirname(local_path), exist_ok=True)
        
        if not blob.exists():
            return False
            
        blob.download_to_filename(local_path)
        logger.info(f"Downloaded gs://{bucket_name}/{gcs_path} to {local_path}")
        return True
    except Exception as e:
        logger.error(f"Failed to download {gcs_path} from GCS: {e}")
        return False

def download_dir_from_gcs(bucket_name: str, gcs_prefix: str, local_dir: str) -> bool:
    """Download a directory recursively from GCS."""
    try:
        storage_client = storage.Client()
        bucket = storage_client.bucket(bucket_name)
        blobs = list(bucket.list_blobs(prefix=gcs_prefix))
        
        if not blobs:
            logger.warning(f"No blobs found with prefix {gcs_prefix}")
            return False
            
        for blob in blobs:
            # Calculate relative path from gcs_prefix
            # blob.name includes the prefix. e.g. prefix="a/b", blob="a/b/c.txt"
            # rel_path = "c.txt"
            rel_path = os.path.relpath(blob.name, gcs_prefix)
            local_path = os.path.join(local_dir, rel_path)
            
            os.makedirs(os.path.dirname(local_path), exist_ok=True)
            blob.download_to_filename(local_path)
            
        logger.info(f"Downloaded directory gs://{bucket_name}/{gcs_prefix} to {local_dir}")
        return True
    except Exception as e:
        logger.error(f"Failed to download directory {gcs_prefix} from GCS: {e}")
        return False
