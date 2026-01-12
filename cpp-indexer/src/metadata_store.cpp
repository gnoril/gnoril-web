#include "metadata_store.hpp"
#include <stdexcept>
#include <cstring>

namespace indexer {

MetadataStore::MetadataStore(const std::string& path, size_t map_size) {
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
    rc = mdb_env_open(env_, path.c_str(), flags, 0664);
    if (rc != 0) {
        mdb_env_close(env_);
        throw std::runtime_error("Failed to open LMDB: " + std::string(mdb_strerror(rc)));
    }

    // Open default database
    MDB_txn* txn;
    rc = mdb_txn_begin(env_, nullptr, 0, &txn);
    if (rc != 0) {
        mdb_env_close(env_);
        throw std::runtime_error("Failed to begin txn: " + std::string(mdb_strerror(rc)));
    }

    rc = mdb_dbi_open(txn, nullptr, MDB_CREATE, &dbi_);
    if (rc != 0) {
        mdb_txn_abort(txn);
        mdb_env_close(env_);
        throw std::runtime_error("Failed to open dbi: " + std::string(mdb_strerror(rc)));
    }

    mdb_txn_commit(txn);
    spdlog::info("LMDB opened: {}", path);
}

MetadataStore::~MetadataStore() {
    if (env_) {
        mdb_dbi_close(env_, dbi_);
        mdb_env_close(env_);
    }
}

std::string MetadataStore::make_key(const std::string& book_id, const std::string& node_id) {
    return book_id + ":" + node_id;
}

std::string MetadataStore::make_edge_key(const std::string& book_id, const std::string& node_id) {
    return book_id + ":edges:" + node_id;
}

bool MetadataStore::put_edges(const std::string& book_id,
                               const std::string& node_id,
                               const std::string& edges_json) {
    std::string key = make_edge_key(book_id, node_id);
    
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

std::string MetadataStore::get_edges(const std::string& book_id, const std::string& node_id) {
    std::string key = make_edge_key(book_id, node_id);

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

bool MetadataStore::put(const std::string& book_id,
                        const std::string& node_id,
                        const std::string& metadata_json) {
    std::string key = make_key(book_id, node_id);
    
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

std::string MetadataStore::get(const std::string& book_id, const std::string& node_id) {
    std::string key = make_key(book_id, node_id);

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

size_t MetadataStore::delete_book(const std::string& book_id) {
    std::string prefix = book_id + ":";
    size_t deleted = 0;

    MDB_txn* txn;
    int rc = mdb_txn_begin(env_, nullptr, 0, &txn);
    if (rc != 0) return 0;

    MDB_cursor* cursor;
    rc = mdb_cursor_open(txn, dbi_, &cursor);
    if (rc != 0) {
        mdb_txn_abort(txn);
        return 0;
    }

    MDB_val k, v;
    rc = mdb_cursor_get(cursor, &k, &v, MDB_FIRST);
    
    while (rc == 0) {
        std::string key(static_cast<char*>(k.mv_data), k.mv_size);
        if (key.starts_with(prefix)) {
            mdb_cursor_del(cursor, 0);
            deleted++;
        }
        rc = mdb_cursor_get(cursor, &k, &v, MDB_NEXT);
    }

    mdb_cursor_close(cursor);
    mdb_txn_commit(txn);
    
    spdlog::info("Deleted {} entries for book {}", deleted, book_id);
    return deleted;
}

std::vector<std::string> MetadataStore::list_nodes(const std::string& book_id) {
    std::string prefix = book_id + ":";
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
        if (key.starts_with(prefix)) {
            nodes.push_back(key.substr(prefix.size()));
        }
        rc = mdb_cursor_get(cursor, &k, &v, MDB_NEXT);
    }

    mdb_cursor_close(cursor);
    mdb_txn_abort(txn);
    return nodes;
}

} // namespace indexer
