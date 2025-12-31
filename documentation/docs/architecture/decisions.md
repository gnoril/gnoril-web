# Architectural Decisions

## ADR 001: Monorepo Structure

*   **Status**: Accepted
*   **Context**: We need to manage multiple services (Go, Python) and shared schemas (Protobuf).
*   **Decision**: Use a single Git repository for all backend services.
*   **Consequences**: Easier code sharing and coordinated changes, but requires disciplined build tooling.

## ADR 002: gRPC for Inter-Service Communication

*   **Status**: Accepted
*   **Context**: Services need to communicate efficiently with strict typing.
*   **Decision**: Use gRPC with Protocol Buffers.
*   **Consequences**: High performance, strong contracts, but requires `protoc` generation steps.

## ADR 003: Repository and Service Pattern

*   **Status**: Accepted
*   **Context**: As the application grows, mixing business logic with database queries in handlers leads to unmaintainable code.
*   **Decision**: Adopt the Repository and Service patterns.
    *   **Repository**: Abstract interface for data access.
    *   **Service**: Contains business logic and orchestrates repositories.
*   **Consequences**:
    *   **Pros**: Improved testability (mocking), separation of concerns, and flexibility to change storage backends.
    *   **Cons**: slightly more boilerplate code (interfaces, structs) for simple CRUD operations.
