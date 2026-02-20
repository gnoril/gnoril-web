FROM python:3.11

WORKDIR /app


# Install dependencies
COPY requirements.txt .
RUN pip install --upgrade pip
RUN pip install --no-cache-dir -r requirements.txt

# Download FastEmbed model during build stage to bake it into the image
RUN python -c "from fastembed import TextEmbedding; TextEmbedding(model_name='jinaai/jina-embeddings-v2-small-en')"

# Copy source and protos
COPY protos protos
COPY src src

# Remove stale generated files if they exist in src/
RUN rm -f src/gnoril_pb2.py src/gnoril_pb2_grpc.py

# Create generated directory
RUN mkdir -p src/generated

# Generate gRPC code
# Note: generating into src/generated
RUN python -m grpc_tools.protoc -Iprotos --python_out=src/generated --grpc_python_out=src/generated protos/gnoril.proto

# Set PYTHONPATH to include src and generated
ENV PYTHONPATH=/app/src:/app/src/generated

# Expose port
EXPOSE 50053

CMD ["python", "src/main.py"]
