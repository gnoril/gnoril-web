FROM python:3.11-slim

WORKDIR /app

# Install system dependencies
RUN apt-get update && apt-get install -y --no-install-recommends \
    build-essential \
    && rm -rf /var/lib/apt/lists/*

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# Download spaCy model for sentence splitting
RUN python -m spacy download en_core_web_sm

# Download FastEmbed model during build stage to bake it into the image
RUN python -c "from fastembed import TextEmbedding; TextEmbedding(model_name='jinaai/jina-embeddings-v2-small-en')"

# Copy proto definitions
COPY protos ./protos

# Copy source code
COPY src ./src

# Create directory for generated code
RUN mkdir -p src/generated
RUN touch src/generated/__init__.py

# Generate Python gRPC code
# we use the proto file from the protos directory
RUN python -m grpc_tools.protoc \
    -I./protos \
    --python_out=./src/generated \
    --grpc_python_out=./src/generated \
    ./protos/gnoril.proto

# Set PYTHONPATH to include generated code
ENV PYTHONPATH="${PYTHONPATH}:/app/src/generated"

# Default entrypoint - run in server mode
CMD ["python", "-m", "src.main", "server"]
