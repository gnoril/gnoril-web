# Build Stage
FROM golang:1.24-alpine AS builder

WORKDIR /app

# Install system dependencies: git and protobuf compiler
RUN apk add --no-cache git protobuf protobuf-dev

# Install Go protobuf plugins
RUN go install google.golang.org/protobuf/cmd/protoc-gen-go@v1.36.5 && \
    go install google.golang.org/grpc/cmd/protoc-gen-go-grpc@v1.5.1

# Copy module files first for caching
COPY go.mod go.sum* ./
RUN go mod download

# Copy source code
COPY . .

# Generate Protobuf Code
# The proto file specifies go_package = "gnoril/data-layer/pkg/api/v1;datalayerv1"
# We generate into a temp dir to handle the full path structure, then move to the correct pkg location
RUN mkdir -p pkg/api/v1
RUN mkdir -p /tmp/protogen
RUN protoc --go_out=/tmp/protogen \
    --go-grpc_out=/tmp/protogen \
    api/proto/gnoril.proto && \
    cp -r /tmp/protogen/gnoril/data-layer/pkg/api/v1/* pkg/api/v1/ && \
    rm -rf /tmp/protogen

# Tidy dependencies after code generation
# This is crucial because generating code adds new imports that go.mod doesn't know about yet
# We also explicitly update grpc and protobuf to match the tools installed above (@latest)
RUN go get google.golang.org/grpc@v1.68.1 google.golang.org/protobuf@v1.36.5
RUN go mod tidy

# Build the application
# CGO_ENABLED=0 for static binary
RUN CGO_ENABLED=0 GOOS=linux go build -o main ./cmd/server

# Run Stage
FROM alpine:latest

WORKDIR /app

# Install basic certificates for HTTPS
RUN apk --no-cache add ca-certificates

# Copy binary from builder
COPY --from=builder /app/main .

# Expose gRPC port
EXPOSE 50051

CMD ["./main"]
