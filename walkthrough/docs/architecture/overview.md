# Architecture Overview

## System Design (Microservices)

The Gnoril backend is structured as a monorepo containing multiple services:

### 1. REST API Gateway (Go)
-   **Tech**: Go, Chi/Gorilla Mux, REST
-   **Responsibility**: Public-facing API. Handles authentication, request validation, and routes to internal services.

### 2. Data Layer (Go - Source of Truth)
-   **Tech**: Go, gRPC, PostgreSQL
-   **Responsibility**: CRUD operations for Users, Books, Annotations, Notes, Chat, and Settings. This is the **canonical data store**.

### 3. Document Indexing Worker (Python - Celery)
-   **Tech**: Python, Celery, Redis (Broker)
-   **Responsibility**: Asynchronous offline processing of uploaded documents. Uses **HippoRAG 2** for intelligent chunking, embedding generation, and knowledge graph extraction.
-   **Triggered**: When a user uploads a new book/document.

### 4. Vector & Graph Store (C++ gRPC)
-   **Tech**: C++, gRPC, usearch, lmdb++
-   **Storage**: Mounted on Google Cloud Storage (GCS)
-   **Responsibility**: High-performance storage and retrieval for:
    -   Vector embeddings (semantic search via usearch)
    -   Chunk data (lmdb++)
    -   Knowledge graph triples (extracted by HippoRAG 2)

### 5. AI Orchestration Service (Python)
-   **Tech**: Python, gRPC, LangChain
-   **Responsibility**: Agent orchestration, RAG pipeline execution, and chat completion. Searches the C++ gRPC service for relevant context during retrieval.

### 6. Authentication (Identity Provider)
-   **Tech**: **Zitadel** (Self-Hosted for Dev, Managed/Self-Hosted for Prod)
-   **Responsibility**:
    -   Identity Management (Users, Roles, Organizations).
    -   OAuth2 / OIDC Provider (Issuing Tokens).
    -   SMTP Handling (via **Mailpit** for local dev, SendGrid for prod).
-   **Middleware**: API Gateway validates tokens via OAuth2 Introspection.

---

## Diagram

```mermaid
graph TD
    subgraph "Client"
        Frontend[React Frontend]
    end

    subgraph "API Layer"
        Gateway[REST API Gateway - Go]
    end

    subgraph "Core Services"
        DataLayer[Data Layer - Go gRPC]
        AIService[AI Orchestration - Python]
    end

    subgraph "Async Processing"
        Celery[Celery Worker - Python]
        Redis[(Redis - Broker)]
    end

    subgraph "Storage"
        Postgres[(PostgreSQL)]
        VectorStore[Vector/Graph Store - C++ gRPC]
        GCS[(Google Cloud Storage)]
    end

    subgraph "Infrastructure"
        Zitadel[Zitadel Identity Provider]
        Mailpit[Mailpit - SMTP Mock]
        LLM[LLM Provider - OpenAI/Gemini]
    end

    Frontend -->|REST| Gateway
    Frontend -->|Login/Auth| Zitadel
    Gateway -->|gRPC| DataLayer
    Gateway -->|gRPC| AIService
    Gateway -->|Introspection| Zitadel
    
    Zitadel -->|SMTP| Mailpit

    DataLayer --> Postgres
    DataLayer -->|Upload Event| Redis
    Redis --> Celery

    Celery -->|HippoRAG 2 Indexing| VectorStore
    VectorStore --> GCS

    AIService -->|Search Embeddings/Graph| VectorStore
    AIService -->|Chat Completion| LLM
```

---

## Data Flow: Document Upload

1.  **User uploads a document** via the REST Gateway.
2.  **Gateway** calls **Data Layer** to store metadata in PostgreSQL.
3.  **Data Layer** pushes a task to **Redis**.
4.  **Celery Worker** picks up the task:
    -   Parses the document (EPUB/PDF).
    -   Chunks text using HippoRAG 2 heuristics.
    -   Generates embeddings.
    -   Extracts knowledge graph triples.
    -   Stores embeddings, chunks, and graph in the **C++ Vector/Graph Store**.
5.  **C++ Service** persists data to **Google Cloud Storage**.

## Data Flow: AI Chat Query

1.  **User sends a chat message** via the REST Gateway.
2.  **Gateway** calls **AI Orchestration Service**.
3.  **AI Service** queries the **C++ Vector/Graph Store** for relevant chunks/graph context.
4.  **AI Service** constructs a prompt with retrieved context.
5.  **AI Service** calls the **LLM Provider** for chat completion.
6.  Response is returned to the user.
