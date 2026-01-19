# Data Layer Setup

The Data Layer is a gRPC service written in Go. It connects to PostgreSQL to manage application entities.

## Prerequisites

- **Go**: v1.23+ (if running locally without Docker)
- **PostgreSQL**: v15+

## 1. Database Setup

The Data Layer expects a database named `gnoril` (or `gnoril_test`). The schema is managed via **GORM AutoMigrate**.

### Automated Migrations
When the service (or binary) starts, it automatically attempts to migrate the schema to match the Go structs.

```bash
# Explicit migration is not needed; just start the service.
go run ./cmd/server/main.go
```

## 2. Environment Variables

Create a `.env` file in `data-layer/` or export these variables:

| Variable | Description | Default (Local) |
| :--- | :--- | :--- |
| `DB_HOST` | Database Hostname | `localhost` |
| `DB_PORT` | Database Port | `5432` |
| `DB_USER` | Setup in your Postgres | `postgres` |
| `DB_PASSWORD` | Setup in your Postgres | `password` |
| `DB_NAME` | Database Name | `gnoril` |
| `DB_SSLMODE` | SSL Mode | `disable` |
| `PORT` | gRPC Server Port | `50051` |
| `SEED_DATA` | If `true`, populates DB with test data on start. | `false` |

## 3. Running Locally

### With Docker
```bash
docker compose up -d data-layer
```

### Without Docker
1.  **Start Postgres**:
    ```bash
    docker compose up -d postgres
    ```
2.  **Run Service**:
    ```bash
    cd data-layer
    # Ensure env vars are set, e.g. via .env or inline
    DB_HOST=localhost PORT=50051 go run ./cmd/server/main.go
    ```

## 4. Verification

Use `grpcui` (web) or `grpcurl` (CLI) to interact with the service.

- **gRPC UI**: http://127.0.0.1:8080 (Mapped via docker-compose)
- **Health Check**:
    ```bash
    grpcurl -plaintext localhost:50051 list
    ```
