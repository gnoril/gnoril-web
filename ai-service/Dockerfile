FROM python:3.11-slim

WORKDIR /app

# Install dependencies
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# Copy source and protos
COPY protos protos
COPY src src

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
