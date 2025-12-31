# API Reference

This document provides the reference for the Gnoril Core Services API. The system exposes a public REST API via the **API Gateway** and an internal gRPC API via the **Data Layer**.

## Authentication

All authenticated endpoints require a valid OAuth2 Access Token issued by Zitadel.

-   **Header**: `Authorization: Bearer <token>`
-   **Issuer**: Zitadel (e.g., `http://127.0.0.1:8084`)

### Getting a Token
Use the standard OAuth2 Authorization Code flow or Client Credentials flow with Zitadel to obtain an access token.

## REST API (API Gateway)

The API Gateway is accessible at `http://127.0.0.1:8085` (locally).

### System

#### `GET /health`
Returns the status of the API Gateway.
-   **Auth**: Public
-   **Response**: `200 OK`

### Users

#### `GET /users/me`
Retrieve the currently authenticated user's profile. If the user does not exist in the local database, they are created automatically based on the token claims.
-   **Auth**: Required
-   **Response**:
    ```json
    {
      "id": "uuid",
      "email": "user@example.com",
      "tier": "free",
      "created_at": "timestamp"
    }
    ```

#### `PATCH /users/me`
Update the authenticated user's profile.
-   **Auth**: Required
-   **Body**:
    ```json
    {
      "preferred_language": "en",
      "tier": "pro"
    }
    ```
-   **Response**: Updated User object

---

## Data Layer (gRPC)

The Data Layer serves as the central source of truth and exposes the following gRPC services.

### `DataLayerService`

#### Users
-   `GetUser(GetUserRequest) returns (User)`
-   `CreateUser(CreateUserRequest) returns (User)`
-   `UpdateUser(UpdateUserRequest) returns (User)`

#### Books
-   `GetBook(GetBookRequest) returns (Book)`
-   `ListBooks(ListBooksRequest) returns (ListBooksResponse)`
-   `CreateBook(CreateBookRequest) returns (Book)`

#### Reading Progress
-   `UpdateReadingProgress(UpdateReadingProgressRequest) returns (ReadingProgress)`
-   `GetReadingProgress(GetReadingProgressRequest) returns (ReadingProgress)`

#### Annotations
-   `CreateAnnotation(CreateAnnotationRequest) returns (Annotation)`
-   `ListAnnotations(ListAnnotationsRequest) returns (ListAnnotationsResponse)`

#### Notes
-   `CreateNote(CreateNoteRequest) returns (Note)`
-   `ListNotes(ListNotesRequest) returns (ListNotesResponse)`
-   `UpdateNote(UpdateNoteRequest) returns (Note)`
-   `DeleteNote(DeleteNoteRequest) returns (Empty)`

#### Chat
-   `CreateChatSession(CreateChatSessionRequest) returns (ChatSession)`
-   `ListChatSessions(ListChatSessionsRequest) returns (ListChatSessionsResponse)`
-   `CreateChatMessage(CreateChatMessageRequest) returns (ChatMessage)`
-   `ListChatMessages(ListChatMessagesRequest) returns (ListChatMessagesResponse)`

#### Tags
-   `UpdateTagUsage(UpdateTagUsageRequest) returns (TagUsage)`
-   `ListTopTags(ListTopTagsRequest) returns (ListTopTagsResponse)`

#### Settings
-   `GetUserSettings(GetUserSettingsRequest) returns (UserSettings)`
-   `UpdateUserSettings(UpdateUserSettingsRequest) returns (UserSettings)`
