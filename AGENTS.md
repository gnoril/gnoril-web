# AGENTS.md - Gnoril Core Services

## Overview

Gnoril is a multi-service monorepo containing:
- **api-gateway** (Go 1.24) - REST API Gateway with Chi router
- **app-layer** (TypeScript/React 19) - Main application frontend
- **landing-layer** (TypeScript/React 19) - Marketing landing page
- **auth-layer** - Ory Kratos identity management
- **data-layer** - PostgreSQL data service
- **orchestration-layer** - Workflow orchestration
- **ingestion-layer** - Document ingestion
- **index-layer** - Search indexing
- **deployment-layer** - Deployment configurations

## Project Structure

```
/home/ahmed/work/gnoril-core-services/
├── api-gateway/          # Go REST API (Chi router)
│   ├── cmd/server/       # Entry point
│   ├── internal/        # Auth, handlers, clients, storage, ws
│   └── go.mod           # Go 1.24, uses testify for tests
├── app-layer/            # React 19 + TypeScript + Vite
│   ├── src/             # Components, pages, contexts, hooks
│   ├── package.json     # Vite, Tailwind 4, Radix UI, Tiptap
│   └── tsconfig.json    # Strict TypeScript
├── landing-layer/        # React 19 marketing site
│   ├── src/
│   ├── package.json     # Same stack as app-layer
│   └── tsconfig.json
├── auth-layer/           # Ory Kratos (Docker)
├── data-layer/           # Go data service
├── orchestration-layer/  # Go orchestration
├── ingestion-layer/      # Go ingestion
├── index-layer/          # Go indexing
└── docker-compose.yaml   # All services orchestration
```

---

## Commands

### API Gateway (Go)

```bash
# Build
cd api-gateway && go build ./cmd/server

# Run (requires Docker services)
./api-gateway/cmd/server/server

# Run tests
cd api-gateway && go test ./...

# Run single test
cd api-gateway && go test -v -run TestNewClient ./internal/auth/kratos/

# Run tests with coverage
cd api-gateway && go test -cover ./...

# Lint (if golangci-lint installed)
cd api-gateway && golangci-lint run
```

### App Layer & Landing Layer (TypeScript/React)

Both use the same commands (replace `landing-layer` with `app-layer` as needed):

```bash
# Install dependencies
cd landing-layer && npm install

# Development
cd landing-layer && npm run dev

# Build for production
cd landing-layer && npm run build

# Lint
cd landing-layer && npm run lint

# Preview production build
cd landing-layer && npm run preview

# Run single test file (if tests exist)
cd landing-layer && npx vitest run src/components/ui/button.test.tsx

# Type check
cd landing-layer && npx tsc --noEmit
```

### Docker Services

```bash
# Start all services
docker-compose up -d

# Start specific service
docker-compose up -d postgres

# View logs
docker-compose logs -f api-gateway

# Stop all
docker-compose down
```

---

## Code Style

### TypeScript/React (app-layer, landing-layer)

**File Organization:**
- Components: `src/components/[domain]/[ComponentName].tsx`
- Pages: `src/pages/[PageName].tsx`
- Hooks: `src/hooks/[useHookName].tsx`
- Utils: `src/lib/utils.ts`
- UI components: `src/components/ui/[component].tsx`

**Naming Conventions:**
- Components: PascalCase (`Hero.tsx`, `ChatView.tsx`)
- Hooks: camelCase with `use` prefix (`useMobile.tsx`)
- Utils: camelCase (`utils.ts`, `cn()`)
- CSS classes: Tailwind utility classes

**Import Order:**
1. React imports (`import { useState } from "react"`)
2. External libraries (`import { motion } from "framer-motion"`)
3. Internal components (`import { HeroVisual } from "./HeroVisual"`)
4. Path aliases (`import { cn } from "@/lib/utils"`)

**TypeScript Settings (tsconfig.app.json):**
- `strict: true`
- `noUnusedLocals: true`
- `noUnusedParameters: true`
- `erasableSyntaxOnly: true` (no `as any`, `@ts-ignore`)
- Module resolution: `bundler`

**React Patterns:**
- Use function components with hooks
- Use `cn()` utility for className merging (clsx + tailwind-merge)
- Use Radix UI primitives for accessible components
- Use Tiptap for rich text editing
- Use Zustand for state management

**Tailwind CSS v4:**
- No `tailwind.config.js` - configured via `@tailwindcss/vite` plugin
- Use `@layer` for custom styles if needed
- Use arbitrary values for one-off styles

### Go (api-gateway)

**File Organization:**
- Main: `cmd/server/main.go`
- Handlers: `internal/handler/[feature]_handler.go`
- Tests: `internal/[package]/[file]_test.go`

**Naming Conventions:**
- Packages: lowercase (`handler`, `client`, `kratos`)
- Functions: PascalCase for exported, camelCase for internal
- Interfaces: PascalCase with `er` suffix (e.g., `Reader`, `StorageProvider`)
- Errors: wrap with `fmt.Errorf("description: %w", err)`

**Import Groups (Go fmt/organize):**
1. Standard library
2. External packages (chi, kratos-client-go, etc.)
3. Internal packages (gnoril/data-layer)

**Testing:**
- Use `github.com/stretchr/testify` for assertions
- Table-driven tests with `t.Run`
- Benchmark tests with `Benchmark` prefix

**Error Handling:**
- Return errors, don't log and continue
- Use custom error types for domain errors
- Wrap errors with context using `%w`

---

## Key Libraries

### Frontend
- **React 19** - UI framework (with React Compiler enabled)
- **Vite 7** - Bundler (rolldown-vite)
- **Tailwind CSS 4** - Styling
- **Radix UI** - Accessible primitives
- **Framer Motion** - Animations
- **Tiptap** - Rich text editor
- **Zustand** - State management
- **React Router 7** - Routing
- **React Three Fiber/Drei** - 3D (landing-layer only)

### Backend (Go)
- **Go 1.24** - Language
- **Chi v5** - HTTP router
- **Kratos Client** - OAuth2/OIDC
- **Cloud Tasks** - Job scheduling
- **Cloud Storage** - File storage
- **testify** - Testing assertions

---

## Common Tasks

| Task | Location | Notes |
|------|----------|-------|
| Auth flow | api-gateway/internal/auth/kratos | Kratos OAuth2 introspection |
| User CRUD | api-gateway/handler/user_handler.go | Via data-layer gRPC |
| Book/Reader | app-layer/src/components/reader/ | EPUB/PDF rendering |
| Chat | app-layer/src/components/chat/ | Tiptap editor + WebSocket |
| Landing page | landing-layer/src/components/landing/ | Marketing content |
| Styling | tailwind-merge + clsx | Use `cn()` utility |

---

## Environment

- **Ports:**
  - App Layer: 8091
  - API Gateway: 8085
  - Kratos Public: 4433
  - Kratos Admin: 4434
  - PostgreSQL: 5432

- **Environment Variables:**
  - See `.env` file in root
  - Kratos uses `KRATOS_ADMIN_URL`, `KRATOS_PUBLIC_URL`

---

## Notes

- This is a monorepo with multiple services - check docker-compose.yaml for service dependencies
- Frontend uses path alias `@/*` pointing to `src/*`
- API Gateway uses local replace in go.mod: `gnoril/data-layer => ../data-layer`
- Tests in Go use testify assertions; skip integration tests requiring external services
- React Compiler is enabled - check React 19 docs for compiler-specific patterns
