#pragma once

#include <string>
#include <lmdb.h>
#include <spdlog/spdlog.h>

namespace indexer {

/**
 * MetadataStore - LMDB-backed key-value store for node metadata and edges
 * 
 * Node Keys: "{book_id}:{node_id}"
 * Edge Keys: "{book_id}:edges:{node_id}"
 * Values: JSON string
 */
class MetadataStore {
public:
    explicit MetadataStore(const std::string& path, size_t map_size = 10ULL * 1024 * 1024 * 1024);
    ~MetadataStore();

    // Disable copy
    MetadataStore(const MetadataStore&) = delete;
    MetadataStore& operator=(const MetadataStore&) = delete;

    // Store node metadata
    bool put(const std::string& book_id, 
             const std::string& node_id,
             const std::string& metadata_json);

    // Retrieve node metadata
    std::string get(const std::string& book_id, const std::string& node_id);

    // Store outgoing edges for a node
    bool put_edges(const std::string& book_id,
                   const std::string& node_id,
                   const std::string& edges_json);

    // Retrieve outgoing edges for a node
    std::string get_edges(const std::string& book_id, const std::string& node_id);

    // Delete all entries for a book (nodes and edges)
    size_t delete_book(const std::string& book_id);

    // Get all node IDs for a book
    std::vector<std::string> list_nodes(const std::string& book_id);

private:
    std::string make_key(const std::string& book_id, const std::string& node_id);
    std::string make_edge_key(const std::string& book_id, const std::string& node_id);

    MDB_env* env_ = nullptr;
    MDB_dbi dbi_;
};

} // namespace indexer
