# Testing Philosophy

Gnoril adheres to a robust testing strategy that emphasizes automation, reliability, and ease of use. Our goal is to ensure high code quality and prevent regressions with minimal manual intervention.

## Core Principles

1.  **Automation First**: All critical paths must be covered by automated tests. If it's manual, it's not tested.
2.  **Shift Left**: Run tests early and often—locally during development and automatically on every Pull Request.
3.  **End-to-End (E2E) Focus**: While unit tests are valuable, we prioritize E2E tests that verify the system behaves correctly from the user's perspective, including database interactions and service dependencies.
4.  **Local Replication**: The test environment should mirror production as closely as possible. If it works in CI, it should work on your machine (and vice versa).

---

## Service Testing Strategies

### Data Layer

The Data Layer is the backbone of our system, handling all database operations. Its testing strategy focuses heavily on integration with a real PostgreSQL database.

**Focus: Local E2E Testing**

We do not mock the database. Instead, we spin up a localized containerized environment to run tests against a real Postgres instance.

#### How to Run Tests Locally

1.  **Start Dependencies**: Ensure your local Docker environment is running.
    ```bash
    docker compose up -d postgres
    ```

2.  **Execute Tests**:
    Navigate to the service directory and run the Go test suite. The tests are configured to automatically connect to your local Postgres instance.
    ```bash
    cd data-layer
    go test ./tests/e2e -v
    ```

#### What We Test

*   **Lifecycle Workflows**: Creating, retrieving, listing, and deleting entities (Users, Books, Notes, Annotations).
*   **Data Integrity**: Verifying that data saved is identical to data retrieved (e.g., verifying JSON fields in User Settings).
*   **Error Handling**: Ensuring the system gracefully handles invalid inputs or missing records.
*   **Associations**: Testing relationships, such as cascade deletes or foreign key constraints (e.g., Annotations linked to Books).

### Future Services

*   **API Gateway**: Will focus on contract testing and authentication flows.
*   **AI Service**: Will utilize recorded/vcr-style responses to deterministically test LLM interactions without incurring API costs.
