import logging
import os
from celery import Celery

logging.basicConfig(level=logging.INFO, format="%(asctime)s - %(levelname)s - %(message)s")
logger = logging.getLogger(__name__)

REDIS_URL = os.environ.get("REDIS_URL", "redis://redis:6379/0")

celery_app = Celery(
    "gnoril_ingestion",
    broker=REDIS_URL,
    backend=REDIS_URL,
)

celery_app.conf.update(
    task_serializer="json",
    accept_content=["json"],
    result_serializer="json",
    timezone="UTC",
    enable_utc=True,
    # Acknowledge after completion so a crashed worker doesn't lose a book job
    task_acks_late=True,
    # Fetch 1 heavy ingestion/embedding task at a time per worker process
    worker_prefetch_multiplier=1,
    broker_connection_retry_on_startup=True,
)


@celery_app.task(
    name="ingestion.process_book",
    bind=True,
    max_retries=2,
    default_retry_delay=15,
)
def process_book_task(self, job_id: str):
    """Run book ingestion, chunking, embedding, and indexing asynchronously."""
    from src.processor import process_job

    logger.info(f"[Celery] Starting process_book_task for job_id={job_id}")
    try:
        process_job(job_id)
        logger.info(f"[Celery] Completed process_book_task for job_id={job_id}")
        return {"status": "completed", "job_id": job_id}
    except Exception as exc:
        logger.error(f"[Celery] Job {job_id} failed: {exc}")
        raise self.retry(exc=exc)
