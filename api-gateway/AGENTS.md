# AGENTS.md

## Overview

REST API Gateway (Go, Chi router). Central entry point for all frontend requests. Handles authentication (Kratos OAuth2), routing to internal services (data-layer, orchestration-layer, ingestion-layer), WebSocket connections, file uploads, and Cloud Run job scheduling.

## Structure

```
./api-gateway/
├── cmd/
│   └── server/
│       └── main.go            # Entry point (Go 1.24)
├── internal/
│   ├── auth/                    # Kratos authentication
│   │   └── kratos/
│   │       ├── client.go        # Kratos gRPC client wrapper
│   │       └── client_test.go  # Auth tests
│   ├── handler/                   # HTTP handlers (users, books, chat, jobs)
│   ├── client/                    # gRPC clients (data-layer, orchestration)
│   ├── job/                       # Job scheduling (Cloud Tasks vs dev)
│   ├── storage/                   # GCS storage provider
│   └── ws/                        # WebSocket handlers
└── go.mod                           # Go module (gnoril/api-gateway)
```

## Where to Look

| Task | Location | Notes |
|------|----------|-------|
| Auth flow | internal/auth/kratos | OAuth2 token validation via Kratos introspection |
| User CRUD | handler/user_handler.go | Users via data-layer |
| Book CRUD | handler/book_handler.go | Books via data-layer |
| Chat | handler/unified_ws_handler.go | WebSocket + orchestration |
| Job调度 | internal/job/ | Cloud Tasks for prod, HTTP for dev |
| Upload/Download | internal/storage/ | GCS storage integration |

## Conventions

- Chi router for REST endpoints (`r.Use`, `r.Post`)
- Separate gRPC clients for data-layer and orchestration-layer
- Kratos admin client for OAuth2 introspection (`KRATOS_ADMIN_URL`)
- Job scheduler abstraction (`JobScheduler` interface)
- Storage provider interface (`StorageProvider` for GCS vs local)
- WebSocket support for real-time chat

## Commands

```bash
cd api-gateway && go build ./cmd/server
# Run directly
./api-gateway/cmd/server/server
# With docker-compose, exposed on :8085
```

## Notes

- Uses go.mod with local replace (`gnoril/data-layer => ../data-layer`)
- Middleware chain: CORS → auth → handler → logging → response
