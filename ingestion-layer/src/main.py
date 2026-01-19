import os
import logging
from flask import Flask, request, jsonify
from src.processor import process_job

# Configure logging
logging.basicConfig(level=logging.INFO, format='%(asctime)s - %(levelname)s - %(message)s')
logger = logging.getLogger(__name__)

app = Flask(__name__)

@app.route("/process", methods=["POST"])
def process():
    """
    Endpoint to trigger processing job.
    Expects JSON: {"job_id": "..."}
    """
    data = request.json
    job_id = data.get("job_id")
    if not job_id:
        return jsonify({"error": "job_id is required"}), 400
    
    logger.info(f"Received trigger for job ID: {job_id}")
    try:
        process_job(job_id)
        return jsonify({"status": "processing_started", "job_id": job_id}), 200
    except Exception as e:
        logger.error(f"Error processing job {job_id}: {e}")
        return jsonify({"error": str(e)}), 500

@app.route('/health', methods=['GET'])
def health():
    return jsonify({"status": "ok"}), 200

def run_server():
    """Run in HTTP Server mode (for local dev)"""
    port = int(os.environ.get("PORT", 8080))
    logger.info(f"Starting ingestion-layer in SERVER mode on port {port}")
    app.run(host='0.0.0.0', port=port)

if __name__ == "__main__":
    run_server()
