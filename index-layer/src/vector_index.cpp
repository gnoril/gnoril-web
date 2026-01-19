#include "vector_index.hpp"
#include <spdlog/spdlog.h>
#include <filesystem>

namespace fs = std::filesystem;

namespace vector_layer {

VectorIndex::VectorIndex(const std::string& base_path, size_t dimension)
    : base_path_(base_path), dimension_(dimension) {
    fs::create_directories(base_path);
    spdlog::info("VectorIndex initialized: path={}, dim={}", base_path, dimension);
}

std::string VectorIndex::get_index_path(const std::string& book_id) {
    return base_path_ + "/" + book_id + ".usearch";
}

index_t& VectorIndex::get_or_create_index(const std::string& book_id) {
    std::lock_guard<std::mutex> lock(mutex_);
    
    auto it = indices_.find(book_id);
    if (it != indices_.end()) {
        return *it->second;
    }

    // Create metric with dimension and cosine similarity
    unum::usearch::metric_punned_t metric(
        dimension_,
        unum::usearch::metric_kind_t::cos_k,
        unum::usearch::scalar_kind_t::f32_k
    );
    
    unum::usearch::index_dense_config_t config;
    config.connectivity = 16;
    config.connectivity_base = 32;

    auto result = index_t::make(metric, config);
    if (!result) {
        spdlog::error("Failed to create index");
        throw std::runtime_error("Failed to create USearch index");
    }
    
    auto idx = std::make_unique<index_t>(std::move(result));
    idx->reserve(100000);  // Reserve space for 100k vectors
    
    auto& ref = *idx;
    indices_[book_id] = std::move(idx);
    
    spdlog::info("Created new index for book: {}", book_id);
    return ref;
}

bool VectorIndex::add_vectors(const std::string& book_id,
                              const float* embeddings,
                              const std::vector<size_t>& sentence_idxs) {
    if (sentence_idxs.empty()) return true;

    auto& idx = get_or_create_index(book_id);
    
    try {
        idx.reserve(idx.size() + sentence_idxs.size());
        for (size_t i = 0; i < sentence_idxs.size(); ++i) {
            const float* vec = embeddings + (i * dimension_);
            idx.add(sentence_idxs[i], vec);  // Key is actual sentence_idx
        }
        
        spdlog::info("Added {} vectors to book {}", sentence_idxs.size(), book_id);
        return true;
    } catch (const std::exception& e) {
        spdlog::error("Failed to add vectors: {}", e.what());
        return false;
    }
}

std::vector<std::pair<size_t, float>> VectorIndex::search(
    const std::string& book_id,
    const float* query,
    size_t k) {
    
    std::vector<std::pair<size_t, float>> results;
    
    std::lock_guard<std::mutex> lock(mutex_);
    auto it = indices_.find(book_id);
    if (it == indices_.end()) {
        spdlog::warn("No index found for book: {}", book_id);
        return results;
    }

    try {
        auto matches = it->second->search(query, k);
        
        for (size_t i = 0; i < matches.size(); ++i) {
            results.emplace_back(static_cast<size_t>(matches[i].member.key), matches[i].distance);
        }
    } catch (const std::exception& e) {
        spdlog::error("Search failed: {}", e.what());
    }

    return results;
}

bool VectorIndex::remove_book(const std::string& book_id) {
    std::lock_guard<std::mutex> lock(mutex_);
    
    auto it = indices_.find(book_id);
    if (it != indices_.end()) {
        indices_.erase(it);
    }

    // Remove persisted file
    std::string path = get_index_path(book_id);
    if (fs::exists(path)) {
        fs::remove(path);
    }

    spdlog::info("Removed index for book: {}", book_id);
    return true;
}

bool VectorIndex::save(const std::string& book_id) {
    std::lock_guard<std::mutex> lock(mutex_);
    
    auto it = indices_.find(book_id);
    if (it == indices_.end()) {
        return false;
    }

    try {
        std::string path = get_index_path(book_id);
        it->second->save(path.c_str());
        spdlog::info("Saved index: {}", path);
        return true;
    } catch (const std::exception& e) {
        spdlog::error("Failed to save index: {}", e.what());
        return false;
    }
}

bool VectorIndex::load(const std::string& book_id) {
    std::string path = get_index_path(book_id);
    if (!fs::exists(path)) {
        return false;
    }

    std::lock_guard<std::mutex> lock(mutex_);
    
    try {
        // Use make(path) to load from file
        auto result = index_t::make(path.c_str());
        if (!result) {
            spdlog::error("Failed to load index from: {}", path);
            return false;
        }
        
        auto idx = std::make_unique<index_t>(std::move(result));
        indices_[book_id] = std::move(idx);
        spdlog::info("Loaded index: {}", path);
        return true;
    } catch (const std::exception& e) {
        spdlog::error("Failed to load index: {}", e.what());
        return false;
    }
}

size_t VectorIndex::get_vector_count(const std::string& book_id) {
    std::lock_guard<std::mutex> lock(mutex_);
    
    auto it = indices_.find(book_id);
    if (it == indices_.end()) {
        return 0;
    }
    return it->second->size();
}

} // namespace vector_layer
