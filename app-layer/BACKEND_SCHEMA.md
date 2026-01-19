# Gnoril Backend Schema Design

Based on the current React application structure, here is the recommended database schema to persist user data, books, and interactions in a backend (e.g., PostgreSQL).

## Core Entities

### 1. Users
Stores user account information.
- `id` (UUID, Primary Key)
- `email` (String, Unique)
- `password_hash` (String)
- `created_at` (Timestamp)
- `updated_at` (Timestamp)

### 2. Books
Stores metadata for the books in the library. The actual binary files (PDF/EPUB) should be stored in an Object Store (like AWS S3) or File System, and referenced here via URL.
- `id` (UUID, Primary Key)
- `user_id` (UUID, Foreign Key -> Users.id)
- `title` (String)
- `author` (String, Nullable)
- `isbn` (String, Nullable)
- `cover_image_url` (String, Nullable) - *URL to cover image*
- `file_url` (String) - *URL to the PDF/EPUB file*
- `file_type` (Enum: 'epub', 'pdf')
- `created_at` (Timestamp)
- `last_opened_at` (Timestamp)

### 3. ReadingProgress
Tracks where the user left off in each book.
- `book_id` (UUID, Foreign Key -> Books.id)
- `user_id` (UUID, Foreign Key -> Users.id)
- `current_cfi` (String) - *Stores EPUB CFI range or PDF Page Number*
- `progress_percent` (Integer) - *0-100*
- `scale` (Float) - *Zoom level (specific to PDF)*
- `last_read_at` (Timestamp)

---

## Content & Interactions

### 4. Annotations
Stores Highlights and Sticky Notes attached to specific text/locations.
- `id` (UUID, Primary Key)
- `book_id` (UUID, Foreign Key -> Books.id)
- `user_id` (UUID, Foreign Key -> Users.id)
- `cfi_range` (String) - *The exact location identifier (CFI for Epub, "Page-Timestamp" for PDF)*
- `type` (Enum: 'highlight', 'note')
- `style` (Enum: 'background', 'text', 'underline', 'strike')
- `color` (String) - *Hex Code*
- `text` (Text) - *The text content that was highlighted*
- `note` (Text) - *User's added note content*
- `chapter` (String) - *Context for where it is (Chapter Title or Page Number)*
- `rects` (JSON/JSONB) - *For PDF: Array of coordinate objects {x,y,w,h}*
- `created_at` (Timestamp)
- `updated_at` (Timestamp)

### 5. Notes (Standalone)
Stores longer-form notes created in the sidebar that may or may not be linked to a specific location.
- `id` (UUID, Primary Key)
- `book_id` (UUID, Foreign Key -> Books.id)
- `user_id` (UUID, Foreign Key -> Users.id)
- `title` (String)
- `content` (Text/Markdown)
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
  - `wordSpacing` (Int)
  - `textAlign` (String)
  - `flow` (String: 'paginated' | 'scrolled')
  - `spread` (String: 'auto' | 'none')
  - `layoutLocked` (Boolean)
  - `invertColors` (Boolean) - *For PDF Dark Mode*
