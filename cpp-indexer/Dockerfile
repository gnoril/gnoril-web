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

# Install dependencies via vcpkg
RUN vcpkg install \
    grpc \
    protobuf \
    simdjson \
    lmdb \
    spdlog

# Install header-only dependencies for USearch directly
RUN git clone --depth 1 https://github.com/Maratyszcza/FP16.git /opt/fp16 && \
    git clone --depth 1 https://github.com/ashvardanian/SimSIMD.git /opt/simsimd

# Copy source
WORKDIR /app
COPY CMakeLists.txt .
COPY protos/ protos/
COPY src/ src/
COPY include/ include/

# Build
RUN cmake -B build -G Ninja \
    -DCMAKE_BUILD_TYPE=Release \
    -DCMAKE_TOOLCHAIN_FILE=${VCPKG_ROOT}/scripts/buildsystems/vcpkg.cmake \
    -DCMAKE_CXX_FLAGS="-I/opt/fp16/include -I/opt/simsimd/include" && \
    cmake --build build --parallel

# Stage 2: Runtime
FROM ubuntu:24.04

RUN apt-get update && apt-get install -y \
    liblmdb0 \
    libssl3 \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# Copy binary
COPY --from=builder /app/build/cpp_indexer /app/cpp_indexer

# Create data directories
RUN mkdir -p /app/data/index /app/data/lmdb

EXPOSE 50052

CMD ["/app/cpp_indexer"]
