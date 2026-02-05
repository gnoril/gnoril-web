# PROJECT KNOWLEDGE BASE

**Generated:** 2026-02-01 | **Commit:** `HEAD` | **Branch:** `main`

## OVERVIEW
Polyglot microservices platform for AI-powered reading & RAG chat. Core: Go (data-layer, api-gateway), Python (ingestion, orchestration), C++ (index/retrieval), React (app, landing). PostgreSQL for persistence, USearch for vector storage, gRPC inter-service communication.

## STRUCTURE
```
./
├── api-gateway/          # REST API Gateway (Go, Chi router, Kratos auth)
├── app-layer/             # Main React app (Vite, React 19, Zustand, Tiptap reader)
├── auth-layer/           # Identity wrapper (Zitadel)
├── data-layer/            # gRPC data service (Go, GORM, PostgreSQL - source of truth)
├── docs/                   # Architecture documentation
├── index-layer/            # Graph indexing (C++, USearch, LMDB, write-only)
├── ingestion-layer/        # Document processing (Python, SpaCy, HippoRAG 2)
├── kratos/               # Ory Kratos identity provider
├── landing-layer/         # Marketing/demo React app (Vite, Three.js, EPUB reader)
├── orchestration-layer/     # RAG orchestration (Python, gRPC, LangChain)
├── retrieval-layer/         # Graph search (C++, USearch, BM25, read-only)
└── walkthrough/           # MkDocs documentation site
```

## WHERE TO LOOK
| Task | Location | Notes |
|------|----------|-------|
| Upload document | ingestion-layer `/process` endpoint | Creates ProcessingJob via data-layer |
| Book CRUD | data-layer gRPC service | Users, Books, Progress, Annotations, Notes, Chat, Tags, Settings |
| RAG chat | orchestration-layer `/StreamChat` | Graph-based agent workflow with LLM response |
| Graph indexing | index-layer `/IndexGraph` | Build USearch index from embeddings (write-only) |
| Graph search | retrieval-layer `/SearchGraph` | Vector similarity + graph traversal (read-only) |
| Reader UI | app-layer components/ | EPUB/PDF reader with Tiptap editor, annotations, notes |
| Landing pages | landing-layer components/ | Hero, features, 3D knowledge graph viz |

## ANTI-PATTERNS (THIS PROJECT)
**Security**
- **NEVER** edit generated gRPC code (`*.pb.go`, `*.pb.py`) - marked with `DO NOT EDIT`
- **NEVER** commit `.env` files containing secrets - `orchestration-layer/src/.env` contains `OPENAI_API_KEY`
- **NEVER** commit build artifacts - `retrieval-layer/build/` tracked in repo (should be `.gitignore`d)
- **DO NOT** clear user state without error handling - `bookStore.ts` TODO: "Revert optimistic update or mark as error"

**Code Quality**
- **ALWAYS** use existing shared types - Duplicated `Book`, `Note`, `Annotation` types across `app-layer/` and `landing-layer/`
- **NEVER** leave TODOs for production features - Multiple unaddressed TODOs in auth stores, page components

**Project-Specific**
- **DO NOT** cite [Book Info] block or [Location Code] as sources in RAG responses - `orchestration-layer/src/service.py:395`
- **NEVER** cite specific phrases in RAG context - `orchestration-layer/src/service.py:383`
- **ALWAYS** validate file uploads before indexing - Ingestion-layer checks token quota

## UNIQUE STYLES
- **Graph-based orchestration** - `orchestration-layer/src/service.py` uses `StateGraph` with agent/tool executor nodes, conditional edges for agentic RAG workflows
- **HippoRAG 2 chunking** - `ingestion-layer/src/structure_generator.py` generates TOC, chapters with LLM fallback; `ingestion-layer/src/chunker.py` creates semantic chunks with sentence extraction
- **USearch-based indexing** - `index-layer/src/vector_index.cpp` builds per-book USearch indices stored as `{book_id}.usearch` binary; `index-layer/src/graph_service.cpp` implements `IndexGraph` RPC
- **Dual React frontends** - Separate `app-layer/` (core reader) and `landing-layer/` (marketing/demo), each with independent `package.json` and build pipeline
- **Zustand state** - Both frontends use Zustand stores with optimistic locking patterns (`version` field for conflict resolution)
- **Tiptap integration** - Rich text editor with KaTeX math, code blocks, mentions, tables via `@tiptap/*` packages

## COMMANDS
```bash
# Development
docker-compose up

# Build individual services
cd api-gateway && go build ./...
cd data-layer && go build ./...
cd ingestion-layer && python -m venv venv && pip install -r requirements.txt
cd orchestration-layer && python -m venv venv && pip install -r requirements.txt
cd index-layer && cmake -B build && cmake --build . --config build
cd retrieval-layer && cmake -B build && cmake --build . --config build
cd app-layer && npm run build
cd landing-layer && npm run build

# Lint
cd app-layer && npm run lint
cd landing-layer && npm run lint
```

## NOTES
- **Auth flows through API gateway** - Kratos OAuth2 introspection, token validation, admin client for user management
- **Optimistic locking** - Used in `bookStore.ts` (revert on error), `data-layer` repositories (version field in updates)
- **Secrets management** - `orchestration-layer/.env` in repo violates security; move to secret store (GCP Secret Manager, environment variables in CI)
- **Cloud Run compatibility** - `data-layer/cmd/server/main.go` wraps gRPC server with h2c for HTTP/2 cleartext support
- **Vector dimensions** - Index layer configurable via `VECTOR_DIMENSION` env (default 512); retrieval layer expects same dimension
- **Graph indexing vs search separation** - Index layer is write-only, retrieval is read-only - separation of concerns enables independent scaling
- **GCS paths** - `index-layer` uses `/app/uploads:{user_id}/` pattern; `retrieval-layer` reads from same GCS location with read-only mount