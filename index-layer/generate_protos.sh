#!/bin/bash
# Generate Python gRPC code from proto files

PROTO_DIR="protos"
OUT_DIR="src/generated"

mkdir -p $OUT_DIR

python -m grpc_tools.protoc \
    -I$PROTO_DIR \
    --python_out=$OUT_DIR \
    --grpc_python_out=$OUT_DIR \
    $PROTO_DIR/gnoril.proto

# Fix imports in generated files
sed -i 's/import gnoril_pb2/from . import gnoril_pb2/' $OUT_DIR/gnoril_pb2_grpc.py

# Create __init__.py
touch $OUT_DIR/__init__.py

echo "Proto generation complete!"
