import os
import grpc
import logging
from google.auth.transport import requests as google_auth_requests
from google.oauth2 import id_token

logger = logging.getLogger(__name__)

class IDTokenCredentials(grpc.AuthMetadataPlugin):
    """gRPC credentials that add ID token to metadata."""
    
    def __init__(self, audience):
        self.audience = audience
        self._request = google_auth_requests.Request()
    
    def __call__(self, context, callback):
        """Add authorization header with ID token."""
        try:
            token = id_token.fetch_id_token(self._request, self.audience)
            metadata = (("authorization", f"Bearer {token}"),)
            callback(metadata, None)
        except Exception as e:
            logger.error(f"Failed to fetch ID token: {e}")
            callback(None, e)

def create_authenticated_channel(target_url):
    """
    Creates a gRPC channel with Cloud Run authentication (matches API Gateway pattern).
    
    Args:
        target_url: The service URL (e.g., "data-layer-xyz.a.run.app:443" or "data-layer:50051")
    
    Returns:
        grpc.Channel: An authenticated gRPC channel
    """
    # Check if we're in local development mode
    insecure_env = os.environ.get("DATA_LAYER_INSECURE", "")
    is_remote = (
        target_url != "" and
        target_url != "localhost:50051" and
        not target_url.startswith("data-layer:") and
        insecure_env != "true"
    )
    
    if not is_remote:
        logger.info(f"Using insecure channel for local development: {target_url}")
        return grpc.insecure_channel(target_url)
    
    # Production: Use secure channel with authentication
    logger.info(f"Creating secure authenticated channel to: {target_url}")
    
    # Extract authority (hostname without port)
    authority = target_url.split(":")[0] if ":" in target_url else target_url
    
    # Create audience URL
    audience = os.environ.get("DATA_LAYER_AUDIENCE", f"https://{authority}")
    
    # Create SSL credentials
    ssl_credentials = grpc.ssl_channel_credentials()
    
    # Create call credentials with ID token
    auth_credentials = grpc.metadata_call_credentials(
        IDTokenCredentials(audience)
    )
    
    # Combine SSL and auth credentials
    composite_credentials = grpc.composite_channel_credentials(
        ssl_credentials,
        auth_credentials
    )
    
    # Create and return the secure channel with authority
    return grpc.secure_channel(
        target_url,
        composite_credentials,
        options=[("grpc.default_authority", authority)]
    )
