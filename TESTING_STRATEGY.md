# Comprehensive Testing Strategy for Gnoril

## 1. When Does Testing Happen? (The "Left-Shift" Principle)

Testing MUST happen **BEFORE** production. 
In a robust DevOps pipeline, testing occurs in these stages:

1.  **Local Development**: You run tests (`npm test`, `go test`) while coding to catch bugs instantly.
2.  **Pull Request (CI)**: When you push code, a CI server (GitHub Actions, Cloud Build) runs all tests automatically. **If tests fail, the code cannot be merged.**
3.  **Staging**: Code is deployed to a "Staging" environment (identical to Prod) for End-to-End (E2E) testing.
4.  **Production**: Only after passing all above stages is code deployed here.

*Note: "Monitoring" and "Observability" happen AFTER production, but "Testing" happens BEFORE.*

---

## 2. Frontend Layer (`gnoril` - React/Vite)

Logic in the frontend (especially synchronization) is complex and prone to regressions.

### Recommended Stack
*   **Test Runner**: [Vitest](https://vitest.dev/) (Native to Vite, fast).
*   **Environment**: `jsdom` (Simulates browser DOM in Node).
*   **Utilities**: `@testing-library/react` (Standard for testing React components).

### What to Test
1.  **Stores (`bookStore`, `authStore`)**:
    *   **Why**: This is where your business logic lives (Sync logic, Optimistic Updates, Merging).
    *   **How**: Import the store, mock the WebSocket, trigger actions, and assert state changes.
    *   *Example*: Verify that `handleUnifiedSync` correctly merges an optimistic note with a server-sent note.

2.  **Complex Components (`PdfReader`)**:
    *   **Why**: To ensure UI handles user interactions (clicks, highlights) correctly.
    *   **How**: Use `render(<PdfReader ... />)` and simulate clicks with `userEvent`.

### Setup Steps
```bash
cd gnoril
npm install -D vitest jsdom @testing-library/react @testing-library/dom
# Create vitest.config.ts
# Create __tests__ folder
```

---

## 3. API Gateway Layer (`api-gateway` - Go)

This layer handles routing, auth, and protocol conversion (HTTP/WS -> gRPC).

### Recommended Stack
*   **Built-in**: `testing` package.
*   **HTTP Helpers**: `net/http/httptest`.
*   **Mocking**: standard interfaces or `testify/mock`.

### What to Test
1.  **Middleware (Auth/CORS)**:
    *   **Why**: Security is critical. Ensure invalid tokens are rejected *before* reaching logic.
    *   **How**: Use `httptest.NewRequest` with various headers and check response codes.

2.  **Handlers**:
    *   **Why**: Ensure request parameters are parsed correctly and gRPC clients are called with right data.
    *   **How**: Mock the `DataLayerClient` interface. Call the handler. Verify the Mock was called with expected arguments.

---

## 4. Data Layer (`data-layer` - Go)

This layer talks to the Database. Logic here is significantly about SQL correctness.

### Recommended Stack
*   **Integration**: [TestContainers for Go](https://golang.testcontainers.org/).
*   **Database**: Real PostgreSQL container.

### What to Test
1.  **Repositories / GORM Queries**:
    *   **Why**: Mocking SQL drivers (`go-sqlmock`) is brittle. It tests *implementation*, not *behavior*. Testing against a real (ephemeral) DB ensures your queries actually run.
    *   **How**:
        1. Test spins up a Postgres Docker container.
        2. Test runs migrations (`gorm.AutoMigrate`).
        3. Test inserts data, runs your query function, and asserts the result.
        4. Container is destroyed.

---

## Summary of Responsibilities

| Layer | Type | Key Tool | Goal |
|-------|------|----------|------|
| **Frontend** | Unit/Integration | Vitest | Verify Sync Logic & UI State |
| **Gateway** | Unit | `httptest` | Verify Routing & Auth |
| **Data** | Integration | TestContainers | Verify SQL & Data Integrity |
