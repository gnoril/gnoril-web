#pragma once

#include <string>
#include <vector>
#include <unordered_map>
#include <memory>
#include <mutex>
#include <usearch/index_dense.hpp>

namespace vector_layer {

using index_t = unum::usearch::index_dense_t;

/**
 * VectorIndex - USearch-backed vector similarity search
 * 
 * Maintains per-book indices for isolation.
 * Vectors are keyed by sentence_idx (uint64_t).
 */
class VectorIndex {
public:
    explicit VectorIndex(const std::string& base_path, size_t dimension = 768);

    // Add vectors for a book with explicit sentence indices
    // sentence_idxs[i] is the key for embeddings[i * dimension]
    bool add_vectors(const std::string& book_id,
                     const float* embeddings,
                     const std::vector<size_t>& sentence_idxs);

    // Search for similar vectors
    std::vector<std::pair<size_t, float>> search(
        const std::string& book_id,
        const float* query,
        size_t k);

    // Remove a book's index
    bool remove_book(const std::string& book_id);

    // Persist index to disk
    bool save(const std::string& book_id);

    // Check if book index is loaded
    bool has_book(const std::string& book_id);

    // Load index from disk (default path)
    bool load(const std::string& book_id);

    // Load index from specific file path
    bool load(const std::string& book_id, const std::string& index_path);

    // Get stats
    size_t get_vector_count(const std::string& book_id);

private:
    std::string get_index_path(const std::string& book_id);
    index_t& get_or_create_index(const std::string& book_id);

    std::string base_path_;
    size_t dimension_;
    std::mutex mutex_;
    std::unordered_map<std::string, std::unique_ptr<index_t>> indices_;
};

} // namespace vector_layer
