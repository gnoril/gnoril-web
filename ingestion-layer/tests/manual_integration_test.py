import os
import sys
import time
import requests
import grpc
import uuid

# Add parent dir to path to import generated code
sys.path.append(os.path.join(os.path.dirname(__file__), '..'))
from src.generated import gnoril_pb2
from src.generated import gnoril_pb2_grpc

def test_ingestion_flow():
    DATA_LAYER_ADDR = os.environ.get("DATA_LAYER_ADDR", "localhost:50051")
    INGESTION_URL = os.environ.get("INGESTION_URL", "http://localhost:8080")

    print(f"Connecting to Data Layer: {DATA_LAYER_ADDR}")
    channel = grpc.insecure_channel(DATA_LAYER_ADDR)
    stub = gnoril_pb2_grpc.DataLayerServiceStub(channel)

    # 1. Create User
    user_id = f"test-user-{uuid.uuid4()}"
    print(f"Creating User: {user_id}")
    try:
        stub.CreateUser(gnoril_pb2.CreateUserRequest(id=user_id, email=f"{user_id}@test.com"))
    except grpc.RpcError as e:
        print(f"Warning creating user: {e}")

    # 2. Create Job
    print("Creating Processing Job...")
    # Using a dummy public PDF
    job = stub.CreateProcessingJob(gnoril_pb2.CreateProcessingJobRequest(
        user_id=user_id,
        file_url="https://www.w3.org/WAI/ER/tests/xhtml/testfiles/resources/pdf/dummy.pdf",
        file_type="pdf",
        title="Integration Test Book",
        author="CI Bot"
    ))
    job_id = job.id
    print(f"Job Created: {job_id}")

    # 3. Trigger Ingestion Layer
    print(f"Triggering Ingestion Layer for Job {job_id}...")
    try:
        resp = requests.post(f"{INGESTION_URL}/process", json={"job_id": job_id})
        if resp.status_code != 200:
             raise Exception(f"Ingestion Layer returned {resp.status_code}: {resp.text}")
    except Exception as e:
        raise Exception(f"Failed to trigger ingestion: {e}")

    # 4. Poll for Completion
    print("Polling for completion...")
    for i in range(60): # Wait 60 seconds max
        job_status = stub.GetProcessingJob(gnoril_pb2.GetProcessingJobRequest(id=job_id))
        print(f"Status: {job_status.status}")
        
        if job_status.status == "completed":
            print("Job Completed Successfully!")
            # Verify Book Created
            if not job_status.book_id:
                raise Exception("Book ID was not set on completed job")
            print(f"Book ID: {job_status.book_id}")
            return
            
        if job_status.status == "failed":
            raise Exception(f"Job Failed: {job_status.error_message}")
            
        time.sleep(1)

    raise Exception("Timeout waiting for job completion")

if __name__ == "__main__":
    try:
        test_ingestion_flow()
    except Exception as e:
        print(f"TEST FAILED: {e}")
        sys.exit(1)
