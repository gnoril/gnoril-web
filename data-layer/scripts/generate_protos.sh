#!/bin/bash
set -e

echo "Generating protobuf code using Docker..."

docker run --rm -v $(pwd):/app -w /app/data-layer golang:1.24-alpine sh -c "
  apk add --no-cache git protobuf protobuf-dev &&
  go install google.golang.org/protobuf/cmd/protoc-gen-go@latest &&
  go install google.golang.org/grpc/cmd/protoc-gen-go-grpc@latest &&
  mkdir -p /tmp/protogen && 
  protoc --go_out=/tmp/protogen --go-grpc_out=/tmp/protogen api/proto/gnoril.proto && 
  cp -r /tmp/protogen/gnoril/data-layer/pkg/api/v1/* pkg/api/v1/
"

echo "Proto generation complete."
