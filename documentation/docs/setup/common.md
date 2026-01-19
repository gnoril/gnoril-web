# C++ Common Base Image (`common/`)

The `common/` directory contains the foundational build instructions for all C++ services in the Gnoril Core ecosystem (such as `cpp-indexer` and `cpp-search`).

## Purpose: Reducing Build Times

C++ development, especially when involving heavy dependencies like gRPC, Protobuf, USearch, and the Google Cloud SDK, can suffer from very long compilation times. These dependencies often take 20-30 minutes to compile from scratch.

To optimize our CI/CD pipelines and local development workflows, we have isolated these heavy dependencies into a **Common Base Image**.

### Build Isolation Strategy

1.  **Dependency Encapsulation**: All third-party libraries and toolchains (vcpkg, CMake, Ninja, gRPC, etc.) are installed and compiled once inside the `common/Dockerfile.base`.
2.  **Layer Caching**: By separating the dependency installation from the service-specific source code, we ensure that Docker can cache the heavy dependency layer.
3.  **Fast Service Builds**: Service-specific Dockerfiles (e.g., in `cpp-indexer/`) start `FROM cpp-base:latest`. This allows them to compile only the application code, reducing service build times from 30+ minutes to under 2 minutes.

## Implementation Details

The base image is defined in `common/Dockerfile.base`. It performs the following:

-   Installs system-level build tools (gcc, cmake, ninja).
-   Bootstraps `vcpkg` for C++ package management.
-   Installs and pre-compiles:
    -   `grpc` & `protobuf`
    -   `simdjson` & `lmdb`
    -   `spdlog`
    -   `google-cloud-cpp[storage]` (GCS SDK)
-   Clones header-only libraries like `SimSIMD` and `FP16`.

## Usage in CI/CD

While previously automated via GitHub Actions, the base image is now managed primarily as an infrastructure component. When dependencies in `common/Dockerfile.base` change, the image should be rebuilt and pushed to the Artifact Registry as `cpp-base:latest`.

Service developers can then rely on this stable foundation for rapid iteration.
