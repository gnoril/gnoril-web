import os
import logging
from google.cloud import storage

logger = logging.getLogger(__name__)

def upload_to_gcs(local_path, bucket_name, destination_blob_name):
    """
    Uploads a file to Google Cloud Storage.
    
    Args:
        local_path: Path to the local file
        bucket_name: Name of the GCS bucket
        destination_blob_name: The path/name of the object in the bucket
    
    Returns:
        str: The gs:// URI of the uploaded file
    """
    try:
        if not bucket_name:
            logger.warning("No GCS_BUCKET_NAME configured, skipping upload.")
            return None

        storage_client = storage.Client()
        bucket = storage_client.bucket(bucket_name)
        blob = bucket.blob(destination_blob_name)

        logger.info(f"Uploading {local_path} to gs://{bucket_name}/{destination_blob_name}...")
        blob.upload_from_filename(local_path)
        
        gcs_uri = f"gs://{bucket_name}/{destination_blob_name}"
        logger.info(f"Upload successful: {gcs_uri}")
        return gcs_uri
        
    except Exception as e:
        logger.error(f"Failed to upload {local_path} to GCS: {e}")
        return None
