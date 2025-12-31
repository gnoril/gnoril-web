# Architectural Patterns

To ensure maintainability, testability, and a clear separation of concerns, Gnoril's backend services follow the **Repository** and **Service** patterns.

## Overview

-   **Handler Layer (gRPC/HTTP)**: Responsible for parsing requests, validating input, and Marshaling/Unmarshaling DTOs. It calls the Service Layer.
-   **Service Layer**: Contains the business logic. It orchestrates calls to Repositories and other services. It does *not* know about the underlying database technology.
-   **Repository Layer**: Abstracts data access. Provides an interface for CRUD operations. The implementation handles the specific database (e.g., PostgreSQL with Gorm).

## Implementation Guide (Go)

### 1. Repository Interface
Define the interface in the `core` or domain package (`pkg/core` or `pkg/domain`).

```go
// pkg/core/user/repository.go

type Repository interface {
    Get(ctx context.Context, id string) (*User, error)
    Create(ctx context.Context, user *User) error
    Update(ctx context.Context, user *User) error
}
```

### 2. Repository Implementation
Implement the interface in the `infrastructure` or `storage` package (`pkg/storage/postgres`).

```go
// pkg/storage/postgres/user_repository.go

type UserRepository struct {
    db *gorm.DB
}

func NewUserRepository(db *gorm.DB) *UserRepository {
    return &UserRepository{db: db}
}

func (r *UserRepository) Get(ctx context.Context, id string) (*User, error) {
    var user User
    err := r.db.WithContext(ctx).First(&user, "id = ?", id).Error
    return &user, err
}
```

### 3. Service Interface & Implementation
Define the service in the `service` package (`pkg/service`).

```go
// pkg/service/user_service.go

type Service interface {
    RegisterUser(ctx context.Context, email string) (*User, error)
}

type UserService struct {
    repo core.UserRepository
}

func NewUserService(repo core.UserRepository) *UserService {
    return &UserService{repo: repo}
}

func (s *UserService) RegisterUser(ctx context.Context, email string) (*User, error) {
    // Business Logic: Check if user exists, validate email, etc.
    existing, _ := s.repo.GetByEmail(ctx, email)
    if existing != nil {
        return nil, ErrUserAlreadyExists
    }
    
    newUser := &User{Email: email}
    return s.repo.Create(ctx, newUser)
}
```

### 4. Dependency Injection
Wire everything up in `cmd/server/main.go`.

```go
func main() {
    db := db.Connect() // Returns *gorm.DB
    
    userRepo := postgres.NewUserRepository(db)
    userService := service.NewUserService(userRepo)
    
    grpcServer := grpc.NewServer()
    pb.RegisterDataLayerServiceServer(grpcServer, handler.NewUserHandler(userService))
}
```

## Benefits
-   **Testability**: You can easily mock the `Repository` interface when testing the `Service`, and mock the `Service` when testing the `Handler`.
-   **Flexibility**: Changing the database (e.g., Postgres to Mongo) only requires writing a new Repository implementation, without touching the Service logic.
-   **Clarity**: Business rules are isolated from SQL queries and HTTP/gRPC details.

## 5. Pagination & Search

### Pagination (Keyset / Token-based)

We use **Keyset Pagination** (often via opaque page tokens) instead of `OFFSET`/`LIMIT` for listing resources. This provides consistent performance even with large datasets and prevents "drifting" (skipping/duplicate items) if data changes between pages.

1.  **Request**: Client sends `page_size` and optional `page_token`.
2.  **Decoding**: Service decodes `page_token` (Base64) to retrieve the cursor (e.g., `created_at` timestamp or `id` of the last item seen).
3.  **Query**: Repository queries where `(created_at, id) < (cursor_time, cursor_id)`.
4.  **Response**: Service encodes the `created_at` + `id` of the *last* item in the result set into a new `next_page_token`.

### Search & Filtering

For complex list endpoints, avoid creating multiple repository methods like `FindActiveUsers`, `FindUsersByName`, etc. Instead, use a **Filter Struct**.

```go
type UserFilter struct {
    Email       *string // Optional exact match
    Tier        *string
    CreatedAfter *time.Time
    PageSize    int
    PageToken   string
}

// Repository
func (r *UserRepository) List(ctx context.Context, filter UserFilter) ([]*User, string, error) {
    query := r.db.WithContext(ctx).Model(&User{})
    
    if filter.Email != nil {
        query = query.Where("email = ?", *filter.Email)
    }
    // ... apply other filters ...
    
    // Apply Pagination logic here...
    
    return users, nextToken, nil
}
```

