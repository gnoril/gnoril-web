#include "metadata_store.hpp"
#include <stdexcept>
#include <cstring>
#include <filesystem>

namespace vector_layer {

MetadataStore::MetadataStore(const std::string& base_path, const std::string& book_id, bool read_only, size_t map_size)
    : book_id_(book_id), db_path_(base_path + "/" + book_id) {
    
    // Create book-specific directory (only if writing)
    if (!read_only) {
        std::filesystem::create_directories(db_path_);
    }
    
    int rc = mdb_env_create(&env_);
    if (rc != 0) {
        throw std::runtime_error("Failed to create LMDB env: " + std::string(mdb_strerror(rc)));
    }

    rc = mdb_env_set_mapsize(env_, map_size);
    if (rc != 0) {
        mdb_env_close(env_);
        throw std::runtime_error("Failed to set LMDB mapsize: " + std::string(mdb_strerror(rc)));
    }

    // MDB_WRITEMAP + MDB_NOSYNC for fast bulk writes (data is re-buildable)
    unsigned int flags = MDB_WRITEMAP | MDB_NOSYNC;
    if (read_only) {
        flags = MDB_RDONLY | MDB_NOSYNC;
    }
    
    rc = mdb_env_open(env_, db_path_.c_str(), flags, 0664);
    if (rc != 0) {
        mdb_env_close(env_);
        throw std::runtime_error("Failed to open LMDB: " + std::string(mdb_strerror(rc)));
    }

    // Open default database
    MDB_txn* txn;
    rc = mdb_txn_begin(env_, nullptr, read_only ? MDB_RDONLY : 0, &txn);
    if (rc != 0) {
        mdb_env_close(env_);
        throw std::runtime_error("Failed to begin txn: " + std::string(mdb_strerror(rc)));
    }

    unsigned int dbi_flags = read_only ? 0 : MDB_CREATE;
    rc = mdb_dbi_open(txn, nullptr, dbi_flags, &dbi_);
    if (rc != 0) {
        mdb_txn_abort(txn);
        mdb_env_close(env_);
        throw std::runtime_error("Failed to open dbi: " + std::string(mdb_strerror(rc)));
    }

    mdb_txn_commit(txn);
    spdlog::info("LMDB opened for book {}: {}", book_id_, db_path_);
}

MetadataStore::~MetadataStore() {
    if (env_) {
        mdb_dbi_close(env_, dbi_);
        mdb_env_close(env_);
    }
}

std::string MetadataStore::make_key(const std::string& node_id) {
    return node_id;  // No book_id prefix needed - DB is already per-book
}

std::string MetadataStore::make_edge_key(const std::string& node_id) {
    return "edges:" + node_id;
}

bool MetadataStore::put_edges(const std::string& node_id,
                               const std::string& edges_json) {
    std::string key = make_edge_key(node_id);
    
    MDB_txn* txn;
    int rc = mdb_txn_begin(env_, nullptr, 0, &txn);
    if (rc != 0) {
        spdlog::error("put_edges: txn begin failed: {}", mdb_strerror(rc));
        return false;
    }

    MDB_val k{key.size(), const_cast<char*>(key.data())};
    MDB_val v{edges_json.size(), const_cast<char*>(edges_json.data())};

    rc = mdb_put(txn, dbi_, &k, &v, 0);
    if (rc != 0) {
        mdb_txn_abort(txn);
        spdlog::error("put_edges failed: {}", mdb_strerror(rc));
        return false;
    }

    mdb_txn_commit(txn);
    return true;
}

std::string MetadataStore::get_edges(const std::string& node_id) {
    std::string key = make_edge_key(node_id);

    MDB_txn* txn;
    int rc = mdb_txn_begin(env_, nullptr, MDB_RDONLY, &txn);
    if (rc != 0) {
        spdlog::error("get_edges: txn begin failed: {}", mdb_strerror(rc));
        return "";
    }

    MDB_val k{key.size(), const_cast<char*>(key.data())};
    MDB_val v;

    rc = mdb_get(txn, dbi_, &k, &v);
    mdb_txn_abort(txn);  // Read-only, just abort

    if (rc == MDB_NOTFOUND) {
        return "";
    }
    if (rc != 0) {
        spdlog::error("get_edges failed: {}", mdb_strerror(rc));
        return "";
    }

    return std::string(static_cast<char*>(v.mv_data), v.mv_size);
}

bool MetadataStore::put(const std::string& node_id,
                        const std::string& metadata_json) {
    std::string key = make_key(node_id);
    
    MDB_txn* txn;
    int rc = mdb_txn_begin(env_, nullptr, 0, &txn);
    if (rc != 0) {
        spdlog::error("put: txn begin failed: {}", mdb_strerror(rc));
        return false;
    }

    MDB_val k{key.size(), const_cast<char*>(key.data())};
    MDB_val v{metadata_json.size(), const_cast<char*>(metadata_json.data())};

    rc = mdb_put(txn, dbi_, &k, &v, 0);
    if (rc != 0) {
        mdb_txn_abort(txn);
        spdlog::error("put failed: {}", mdb_strerror(rc));
        return false;
    }

    mdb_txn_commit(txn);
    return true;
}

std::string MetadataStore::get(const std::string& node_id) {
    std::string key = make_key(node_id);

    MDB_txn* txn;
    int rc = mdb_txn_begin(env_, nullptr, MDB_RDONLY, &txn);
    if (rc != 0) {
        spdlog::error("get: txn begin failed: {}", mdb_strerror(rc));
        return "";
    }

    MDB_val k{key.size(), const_cast<char*>(key.data())};
    MDB_val v;

    rc = mdb_get(txn, dbi_, &k, &v);
    mdb_txn_abort(txn);  // Read-only, just abort

    if (rc == MDB_NOTFOUND) {
        return "";
    }
    if (rc != 0) {
        spdlog::error("get failed: {}", mdb_strerror(rc));
        return "";
    }

    return std::string(static_cast<char*>(v.mv_data), v.mv_size);
}

// delete_book() removed - just delete the entire directory instead

std::vector<std::string> MetadataStore::list_nodes() {
    std::vector<std::string> nodes;

    MDB_txn* txn;
    int rc = mdb_txn_begin(env_, nullptr, MDB_RDONLY, &txn);
    if (rc != 0) return nodes;

    MDB_cursor* cursor;
    rc = mdb_cursor_open(txn, dbi_, &cursor);
    if (rc != 0) {
        mdb_txn_abort(txn);
        return nodes;
    }

    MDB_val k, v;
    rc = mdb_cursor_get(cursor, &k, &v, MDB_FIRST);
    
    while (rc == 0) {
        std::string key(static_cast<char*>(k.mv_data), k.mv_size);
        // Skip edge keys
        if (!key.starts_with("edges:")) {
            nodes.push_back(key);
        }
        rc = mdb_cursor_get(cursor, &k, &v, MDB_NEXT);
    }

    mdb_cursor_close(cursor);
    mdb_txn_abort(txn);
    return nodes;
}

} // namespace vector_layer
