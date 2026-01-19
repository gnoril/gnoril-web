# Toolchain Layer (`toolchain-layer/`)

The `toolchain-layer/` directory contains the foundational build instructions for all C++ services in the Gnoril Core ecosystem (such as `index-layer` and `retrieval-layer`).

## Purpose: Reducing Build Times

C++ development, especially when involving heavy dependencies like gRPC, Protobuf, USearch, and the Google Cloud SDK, can suffer from very long compilation times. These dependencies often take 20-30 minutes to compile from scratch.

To optimize our CI/CD pipelines and local development workflows, we have isolated these heavy dependencies into a **Common Base Image**.

### Build Isolation Strategy

1.  **Dependency Encapsulation**: All third-party libraries and toolchains (vcpkg, CMake, Ninja, gRPC, etc.) are installed and compiled once inside the `toolchain-layer/Dockerfile.base`.
2.  **Layer Caching**: By separating the dependency installation from the service-specific source code, we ensure that Docker can cache the heavy dependency layer.
3.  **Fast Service Builds**: Service-specific Dockerfiles (e.g., in `index-layer/`) start `FROM cpp-base:latest`. This allows them to compile only the application code, reducing service build times from 30+ minutes to under 2 minutes.

## Implementation Details

The base image is defined in `toolchain-layer/Dockerfile.base`. It performs the following:

-   Installs system-level build tools (gcc, cmake, ninja).
-   Bootstraps `vcpkg` for C++ package management.
-   Installs and pre-compiles:
    -   `grpc` & `protobuf`
    -   `simdjson` & `lmdb`
    -   `spdlog`
    -   `google-cloud-cpp[storage]` (GCS SDK)
-   Clones header-only libraries like `SimSIMD` and `FP16`.

## Local Usage

The base image is intended for **local development** and **build caching**. When building C++ services locally, using this base image ensures that you do not need to wait for heavy dependencies to re-compile every time you make a change to the service logic.

### How it optimizes local builds

1. **Layer Sharing**: Docker identifies that multiple services (`index-layer`, `retrieval-layer`) share the same base layers.
2. **Persistence**: Once built locally, the base image remains in your local Docker registry, serving as a stable environment for all subsequent service builds.

> **Note**: This base image is not part of the remote CI/CD pipeline and is not pushed to any Artifact Registry. It is strictly a tool to facilitate faster local iteration and consistent build environments across the development team.
