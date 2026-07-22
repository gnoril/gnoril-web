# Build stage
FROM golang:1.24-alpine AS builder

WORKDIR /app

# Install protoc and dependencies
RUN apk add --no-cache protobuf protobuf-dev git

# Copy go mod files for both services
COPY api-gateway/go.mod api-gateway/go.sum* ./api-gateway/
COPY data-layer/go.mod data-layer/go.sum* ./data-layer/

WORKDIR /app/api-gateway
RUN go mod download

# Copy source code
COPY api-gateway/ ./
COPY data-layer/ ../data-layer/

# Install protoc-gen-go and protoc-gen-go-grpc
RUN go install google.golang.org/protobuf/cmd/protoc-gen-go@v1.36.5
RUN go install google.golang.org/grpc/cmd/protoc-gen-go-grpc@v1.5.1

# Generate protobuf code logic matching data-layer/Dockerfile
WORKDIR /app/data-layer
RUN mkdir -p pkg/api/v1
RUN mkdir -p /tmp/protogen
RUN protoc --go_out=/tmp/protogen \
    --go-grpc_out=/tmp/protogen \
    api/proto/gnoril.proto && \
    cp -r /tmp/protogen/gnoril/data-layer/pkg/api/v1/* pkg/api/v1/ && \
    rm -rf /tmp/protogen

WORKDIR /app/api-gateway
# Tidy dependencies and build
RUN go mod tidy
RUN CGO_ENABLED=0 GOOS=linux go build -o /api-gateway ./cmd/server

# Runtime stage
FROM alpine:latest

WORKDIR /app

# Install ca-certificates for HTTPS
RUN apk --no-cache add ca-certificates

COPY --from=builder /api-gateway /app/api-gateway

EXPOSE 8085

CMD ["/app/api-gateway"]
