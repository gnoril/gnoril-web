#pragma once

#include <string>
#include <lmdb.h>
#include <spdlog/spdlog.h>

namespace vector_layer {

/**
 * MetadataStore - LMDB-backed key-value store for node metadata and edges
 * 
 * Per-book database at: {base_path}/{book_id}/
 * Node Keys: "{node_id}"
 * Edge Keys: "edges:{node_id}"
 * Values: JSON string
 */
class MetadataStore {
public:
    // Create per-book LMDB database at base_path/book_id/
    explicit MetadataStore(const std::string& base_path, 
                          const std::string& book_id,
                          bool read_only = false,
                          size_t map_size = 1ULL * 1024 * 1024 * 1024);  // 1GB per book
    ~MetadataStore();

    // Disable copy
    MetadataStore(const MetadataStore&) = delete;
    MetadataStore& operator=(const MetadataStore&) = delete;

    // Store node metadata (book_id implicit from instance)
    bool put(const std::string& node_id,
             const std::string& metadata_json);

    // Retrieve node metadata
    std::string get(const std::string& node_id);

    // Store outgoing edges for a node
    bool put_edges(const std::string& node_id,
                   const std::string& edges_json);

    // Retrieve outgoing edges for a node
    std::string get_edges(const std::string& node_id);

    // Get all node IDs for this book
    std::vector<std::string> list_nodes();
    
    // Get the book ID for this store
    const std::string& book_id() const { return book_id_; }
    
    // Get the database path
    const std::string& db_path() const { return db_path_; }

private:
    std::string make_key(const std::string& node_id);
    std::string make_edge_key(const std::string& node_id);

    std::string book_id_;
    std::string db_path_;  // Full path: base_path/book_id/
    MDB_env* env_ = nullptr;
    MDB_dbi dbi_;
};

} // namespace vector_layer
