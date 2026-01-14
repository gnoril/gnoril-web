# Stage 1: Build
FROM ubuntu:24.04 AS builder

ENV DEBIAN_FRONTEND=noninteractive

# Install build dependencies (including vcpkg requirements)
RUN apt-get update && apt-get install -y \
    build-essential \
    cmake \
    ninja-build \
    git \
    pkg-config \
    libssl-dev \
    libz-dev \
    liblmdb-dev \
    curl \
    zip \
    unzip \
    tar \
    && rm -rf /var/lib/apt/lists/*

# Install vcpkg for C++ package management
WORKDIR /opt
RUN git clone https://github.com/Microsoft/vcpkg.git && \
    ./vcpkg/bootstrap-vcpkg.sh

ENV VCPKG_ROOT=/opt/vcpkg
ENV PATH="${VCPKG_ROOT}:${PATH}"

# Install dependencies via vcpkg (including GCS SDK for production)
RUN vcpkg install \
    grpc \
    protobuf \
    simdjson \
    lmdb \
    spdlog \
    google-cloud-cpp[storage]

# Install header-only dependencies for USearch directly
RUN git clone --depth 1 https://github.com/Maratyszcza/FP16.git /opt/fp16 && \
    git clone --depth 1 https://github.com/ashvardanian/SimSIMD.git /opt/simsimd

# Copy source
WORKDIR /app
COPY CMakeLists.txt .
COPY protos/ protos/
COPY src/ src/
COPY include/ include/

# Build with GCS enabled for production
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
