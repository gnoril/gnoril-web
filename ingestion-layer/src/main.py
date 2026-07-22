import os
import logging
from flask import Flask, request, jsonify
from src.processor import process_job
from src.celery_app import process_book_task
from src.metadata_extractor import extract_book_metadata

# Configure logging
logging.basicConfig(level=logging.INFO, format='%(asctime)s - %(levelname)s - %(message)s')
logger = logging.getLogger(__name__)

app = Flask(__name__)

@app.route("/process", methods=["POST"])
def process():
    """
    Enqueue a book processing job onto Celery/Redis (returns 202 immediately).
    Set USE_CELERY=false to fall back to synchronous in-process execution.
    """
    data = request.json or {}
    job_id = data.get("job_id")
    if not job_id:
        return jsonify({"error": "job_id is required"}), 400

    logger.info(f"Received trigger for job ID: {job_id}")

    if os.environ.get("USE_CELERY", "true").lower() == "true":
        try:
            task = process_book_task.delay(job_id)
            logger.info(f"Enqueued job {job_id} to Celery (task_id={task.id})")
            return jsonify({"status": "queued", "job_id": job_id, "task_id": task.id}), 202
        except Exception as e:
            logger.error(f"Failed to enqueue job {job_id} to Celery: {e}")
            return jsonify({"status": "failed", "job_id": job_id, "error": str(e)}), 500

    try:
        process_job(job_id)
        return jsonify({"status": "completed", "job_id": job_id}), 200
    except Exception as e:
        logger.error(f"Job {job_id} failed: {e}")
        return jsonify({"status": "failed", "job_id": job_id, "error": str(e)}), 500


@app.route("/extract-metadata", methods=["POST"])
def extract_metadata():
    """Extract title, author, and cover image from an uploaded PDF or EPUB."""
    data = request.json or {}
    file_url = data.get("file_url", "")
    user_id = data.get("user_id", "default")
    if not file_url:
        return jsonify({"error": "file_url is required"}), 400

    try:
        meta = extract_book_metadata(file_url, user_id)
        return jsonify(meta), 200
    except Exception as e:
        logger.warning(f"Metadata extraction failed for {file_url}: {e}")
        return jsonify({"title": "", "author": "", "cover_url": ""}), 200


@app.route('/health', methods=['GET'])
def health():
    return jsonify({"status": "ok"}), 200

def run_server():
    """Run in HTTP Server mode"""
    port = int(os.environ.get("PORT", 8080))
    logger.info(f"Starting ingestion-layer in SERVER mode on port {port}")
    app.run(host='0.0.0.0', port=port)

if __name__ == "__main__":
    run_server()
