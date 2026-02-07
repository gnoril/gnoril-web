FROM python:3.11-slim

WORKDIR /app

# Install system dependencies for building
RUN apt-get update && apt-get install -y --no-install-recommends \
    gcc \
    g++ \
    && rm -rf /var/lib/apt/lists/*

# Copy requirements and install Python dependencies
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# Copy proto files and generate Python code
COPY protos/ /app/protos/
COPY generate_protos.sh .
RUN chmod +x generate_protos.sh && ./generate_protos.sh

# Copy source code
COPY src/ /app/src/

# Create data directories
RUN mkdir -p /app/data/index /app/data/lmdb

ENV PYTHONUNBUFFERED=1
ENV PYTHONPATH=/app/src

# Default ports
EXPOSE 50052 50053

CMD ["python", "src/main.py"]
