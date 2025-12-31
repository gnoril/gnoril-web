# Gnoril Backend Schema Design

## Core Entities

### 1. Users
Stores user account information.
```sql
CREATE TABLE users (
    id UUID PRIMARY KEY, -- Must match the ID from Google Identity Platform
    email VARCHAR(255) UNIQUE NOT NULL,
    home_shard VARCHAR(50) NOT NULL, -- e.g., 'europe-west1'
    preferred_language VARCHAR(10) DEFAULT 'en',
    tier VARCHAR(20) DEFAULT 'free', -- 'free' or 'pro'
    storage_used_bytes BIGINT DEFAULT 0, -- To track your 3-book/size limits
    version INTEGER DEFAULT 1, -- Optimistic Locking
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);
```

### 2. Books
Stores metadata for the books in the library. The actual binary files (PDF/EPUB) should be stored in an Object Store (like AWS S3), and referenced here.
- `id` (UUID, Primary Key)
- `user_id` (UUID, Foreign Key -> Users.id)
- `title` (String)
- `author` (String, Nullable)
- `isbn` (String, Nullable)
- `cover_image_url` (String, Nullable)
- `file_url` (String, URL to S3 objects)
- `file_type` (Enum: 'epub', 'pdf')
- `version` (Integer, Default 1) - *Optimistic Locking*
- `created_at` (Timestamp)
- `last_opened_at` (Timestamp)

### 3. ReadingProgress
Tracks where the user left off in each book.
- `book_id` (UUID, Foreign Key -> Books.id)
- `user_id` (UUID, Foreign Key -> Users.id)
- `current_cfi` (String) - *Stores EPUB CFI range or PDF Page Number*
- `progress_percent` (Integer) - *0-100*
- `scale` (Float) - *Zoom level (for PDF)*
- `last_read_at` (Timestamp)
- `version` (Integer, Default 1)

---

## Content & Interactions

### 4. Annotations
Stores Highlights and Sticky Notes attached to specific text/locations.
- `id` (UUID, Primary Key)
- `book_id` (UUID, Foreign Key -> Books.id)
- `user_id` (UUID, Foreign Key -> Users.id)
- `cfi_range` (String) - *The exact location identifier*
- `type` (Enum: 'highlight', 'note')
- `style` (Enum: 'background', 'text', 'underline', 'strike')
- `color` (String) - *Hex Code*
- `text` (Text) - *The text content that was highlighted*
- `note` (Text) - *User's added note content*
- `chapter_title` (String) - *Context for where it is*
- `rects` (JSON/JSONB) - *For PDF: Array of coordinate objects {x,y,w,h}*
- `version` (Integer, Default 1)
- `created_at` (Timestamp)
- `updated_at` (Timestamp)

### 5. Notes (Standalone)
Stores longer-form notes created in the sidebar that may or may not be linked to a specific location.
- `id` (UUID, Primary Key)
- `book_id` (UUID, Foreign Key -> Books.id)
- `user_id` (UUID, Foreign Key -> Users.id)
- `title` (String)
- `content` (Text/Markdown)
- `version` (Integer, Default 1)
- `created_at` (Timestamp)
- `updated_at` (Timestamp)

---

## AI & Chat

### 6. ChatSessions
Groups messages into conversation threads.
- `id` (UUID, Primary Key)
- `book_id` (UUID, Foreign Key -> Books.id)
- `user_id` (UUID, Foreign Key -> Users.id)
- `title` (String)
- `created_at` (Timestamp)
- `updated_at` (Timestamp)

### 7. ChatMessages
Individual messages within a session.
- `id` (UUID, Primary Key)
- `session_id` (UUID, Foreign Key -> ChatSessions.id)
- `role` (Enum: 'user', 'assistant')
- `content` (Text)
- `refs` (JSON/JSONB) - *Stores mentions/tags metadata (e.g. { "@tag": "cfi..." })*
- `created_at` (Timestamp)

### 8. TagUsage
Tracks frequency of tags for autocomplete ranking.
- `user_id` (UUID, Foreign Key -> Users.id)
- `book_id` (UUID, Foreign Key -> Books.id)
- `tag` (String)
- `count` (Integer)

---

## Configuration

### 9. UserSettings
Stores global and reader-specific preferences.
- `user_id` (UUID, Primary Key, Foreign Key -> Users.id)
- `theme` (Enum: 'light', 'dark')
- `sidebar_collapsed` (Boolean)
- `reader_config` (JSON/JSONB)
  - `fontSize` (Int)
  - `fontFamily` (String)
  - `lineHeight` (Float)
  - `margin` (Int)
  - `textAlign` (String)
  - `invertColors` (Boolean) - *For PDF Dark Mode*
- `version` (Integer, Default 1)

---

## Data Integrity Strategy

### Optimistic Concurrency Control (Row Versioning)
To prevent **User A** overwritting **User B**'s changes (or race conditions from multiple devices), we implement **Optimistic Locking** using the `version` column.

**Logic:**
1.  Read the record (get `id` and current `version`, e.g., 5).
2.  Application performs logic/edits.
3.  Update SQL:
    ```sql
    UPDATE table_name 
    SET column = 'new_value', version = version + 1 
    WHERE id = '...' AND version = 5;
    ```
4.  If the number of rows affected is **0**, it means the record was modified by another process (version is now 6+). The application should throw a `StaleObjectException` or reload and merge.

### Attribute-Level Auditing (Optional Extension)
If we specifically need to prevent data loss on a *per-attribute* basis (e.g., merging two people editing different fields), we can conceptually treat the row version as the master lock. True per-attribute versioning is complex (requires CRDTs or a history table like `UsersAuditLog` that tracks `(entity_id, attribute_name, old_value, new_value, changed_at)`). For this MVP, standard **Row Versioning** is recommended.

## Potential Missing Pieces / Considerations

Based on the requirements for a "Cursor for Studying" and advanced reader:

1.  **Collections / Shelves**:
    -   Users often want to organize books into custom collections (e.g., "Thesis Research", "Sci-Fi").
    -   *Proposal*: `Collections` table + `CollectionBooks` join table.

2.  **Vector Store References**:
    -   If using RAG (Retrieval Augmented Generation), we typically Chunk books and store embeddings.
    -   While the vectors might live in Qdrant/FAISS, we might need a table in Postgres to track `Chunks` status or map `chunk_id` back to `book_id`/`cfi_range` efficiently if not fully contained in the vector store metadata.

3.  **Cross-Document Links (The Knowledge Graph)**:
    -   The prompt mentions a "3D Knowledge Graph".
    -   If we want persistent graph connections between concepts/notes/books, we might need a `Links` or `Relations` table defining Subject-Predicate-Object triples if they aren't purely generated on the fly.

4.  **File Integrity**:
    -   `file_hash` (SHA256) in `Books` table to prevent duplicate uploads or verify integrity.
    -   `file_size_bytes` in `Books` to double-check storage limits without S3 API calls.

5.  **Audit Logs**:
    -   For security/debugging, tracking sensitive actions (deletions, huge exports).

6.  **Shared Resources (Collaboration)**:
    -   If multiple users can edit/view the same book/notes in the future. Currently looks single-user focused.
