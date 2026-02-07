"""NPY file loader for numpy embeddings."""
import logging
from dataclasses import dataclass
from typing import Optional

import numpy as np

logger = logging.getLogger(__name__)


@dataclass
class NpyData:
    """Container for loaded NPY data."""
    data: np.ndarray
    num_vectors: int
    dimension: int


def load_npy(path: str) -> Optional[NpyData]:
    """
    Load embeddings from a .npy file.
    
    Args:
        path: Path to the .npy file
        
    Returns:
        NpyData with embeddings, or None on failure
    """
    try:
        data = np.load(path)
        
        # Ensure 2D array
        if data.ndim == 1:
            data = data.reshape(1, -1)
        
        # Ensure float32
        if data.dtype != np.float32:
            data = data.astype(np.float32)
        
        num_vectors, dimension = data.shape
        
        logger.info(f"Loaded NPY: {num_vectors} vectors, dim={dimension}")
        
        return NpyData(
            data=data,
            num_vectors=num_vectors,
            dimension=dimension
        )
        
    except Exception as e:
        logger.error(f"Failed to load NPY file {path}: {e}")
        return None
