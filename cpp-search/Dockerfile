# Stage 1: Build
# Use pre-built base image with all dependencies
FROM asia-south1-docker.pkg.dev/project-884dde1a-255d-4d73-af1/dev-auth/cpp-base:latest AS builder

ENV DEBIAN_FRONTEND=noninteractive
ENV VCPKG_ROOT=/opt/vcpkg
ENV PATH="${VCPKG_ROOT}:${PATH}"

# Copy source
WORKDIR /app
COPY CMakeLists.txt .
COPY protos/ protos/
COPY src/ src/
COPY include/ include/

# Build with GCS enabled for production
# Dependencies are already installed in /opt/vcpkg
RUN cmake -B build -G Ninja \
    -DCMAKE_BUILD_TYPE=Release \
    -DCMAKE_TOOLCHAIN_FILE=${VCPKG_ROOT}/scripts/buildsystems/vcpkg.cmake \
    -DCMAKE_CXX_FLAGS="-I/opt/fp16/include -I/opt/simsimd/include" \
    -DUSE_GCS=ON && \
    cmake --build build --parallel

# Stage 2: Runtime
FROM ubuntu:24.04

RUN apt-get update && apt-get install -y \
    liblmdb0 \
    libssl3 \
    ca-certificates \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# Copy binary
COPY --from=builder /app/build/cpp_search /app/cpp_search

# Create data directories for indexes and metadata
RUN mkdir -p /app/data/index /app/data/metadata

ENV PORT=50053
EXPOSE 50053

CMD ["/app/cpp_search"]
