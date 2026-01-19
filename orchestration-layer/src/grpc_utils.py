import grpc
import logging
import google.auth
import google.auth.transport.requests
import google.oauth2.id_token

logger = logging.getLogger("orchestration-layer")

class IDTokenCredentials(grpc.AuthMetadataPlugin):
    """Metadata plugin to append ID token to gRPC calls."""
    def __init__(self, audience):
        self._audience = audience
        self._request = google.auth.transport.requests.Request()

    def __call__(self, context, callback):
        try:
            token = google.oauth2.id_token.fetch_id_token(self._request, self._audience)
            callback((('authorization', f'Bearer {token}'),), None)
        except Exception as e:
            logger.error(f"Failed to fetch ID token: {e}")
            callback(None, e)

def create_grpc_channel(target_address, insecure=False):
    """
    Creates a gRPC channel.
    
    Args:
        target_address: The address of the service (e.g., 'service-name:443' or 'service-name:8080')
        insecure: If True, returns an insecure channel. If False, returns a secure channel with ID token auth.
    
    Returns:
        grpc.aio.Channel: The configured gRPC channel.
    """
    if insecure:
        logger.info(f"Connecting to {target_address} via INSECURE channel")
        return grpc.aio.insecure_channel(target_address)
    
    logger.info(f"Connecting to {target_address} via SECURE channel with ID Token")
    
    # Cloud Run services are typically addressed via HTTPS (port 443 implicit or explicit)
    # The audience for ID token generation MUST be the full URL (e.g., https://service-url)
    # For simplicity, we assume the target_address is the hostname and we prepend https://
    # If the address has a port, we strip it for the audience if it's 443, or keep it depending on Cloud Run requirements.
    # Usually Cloud Run audience is just `https://<service-url>`.
    
    # Heuristic for audience:
    # Cloud Run audience should be the Service URL (e.g. https://service-name.run.app)
    # It should NOT include the port if it's the default 443.
    audience = target_address
    
    # 1. Strip protocol if present in target_address (though unusual for gRPC target strings)
    if "://" in audience:
        audience = audience.split("://")[-1]
        
    # 2. Strip port if present
    if ":" in audience:
        audience = audience.split(":")[0]
        
    # 3. Prepend https:// schema for the final audience string
    audience = f"https://{audience}"

    # Create SSL credentials (uses system default root CA)
    ssl_creds = grpc.ssl_channel_credentials()
    
    # Create Call Credentials that inject the ID Token
    # We use the constructed audience
    auth_plugin = IDTokenCredentials(audience=audience)
    call_creds = grpc.metadata_call_credentials(auth_plugin)
    
    # Combine them
    composite_creds = grpc.composite_channel_credentials(ssl_creds, call_creds)
    
    return grpc.aio.secure_channel(target_address, composite_creds)
