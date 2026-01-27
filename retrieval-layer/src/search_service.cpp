#include "search_service.hpp"
#include "metadata_store.hpp"
#include "npy_loader.hpp"
#include "gcs_storage.hpp"
#include "bm25_index.hpp"
#include <spdlog/spdlog.h>
#include <nlohmann/json.hpp>
#include <filesystem>
#include <fstream>

namespace search {

GraphSearchServiceImpl::GraphSearchServiceImpl(
    const std::string& lmdb_base_path, vector_layer::VectorIndex& vectors)
    : lmdb_base_path_(lmdb_base_path), vectors_(vectors) {}

bool GraphSearchServiceImpl::ensureBookLoaded(const std::string& book_id, const std::string& user_id) {
    if (loaded_books_.count(book_id)) {
        return true;
    }
    
    spdlog::info("Loading book {} from storage...", book_id);
    
    if (vectors_.has_book(book_id)) {
        loaded_books_.insert(book_id);
        return true;
    }
    
    std::string data_dir = std::getenv("DATA_DIR") ? std::getenv("DATA_DIR") : "/app/data";
    std::string index_file = data_dir + "/index/" + book_id + ".usearch";
    
    // Download from GCS if not local
    if (!std::filesystem::exists(index_file)) {
        vector_layer::GCSStorage gcs;
        if (gcs.is_enabled()) {
            spdlog::info("Downloading index from GCS...");
            if (!gcs.download_book_index(book_id, user_id, data_dir)) {
                spdlog::error("Failed to download index for book {}", book_id);
                return false;
            }
        } else {
            spdlog::error("Index not found and GCS disabled");
            return false;
        }
    }
    
    // Load vector index
    if (!vectors_.load(book_id, index_file)) {
        spdlog::error("Failed to load vector index");
        return false;
    }
    
    // Build BM25 index from chunks
    std::string chunks_file = data_dir + "/chunks/" + book_id + "_chunks.json";
    if (!std::filesystem::exists(chunks_file)) {
        vector_layer::GCSStorage gcs;
        if (gcs.is_enabled()) {
            std::filesystem::create_directories(data_dir + "/chunks");
            std::string gcs_path = "indexes/" + book_id + "/chunks.json";
            if (!gcs.download_file(gcs_path, chunks_file)) {
                gcs_path = "uploads/" + user_id + "/" + book_id + "/" + book_id + "_chunks.json";
                gcs.download_file(gcs_path, chunks_file);
            }
        }
    }
    
    // Load chunks and build BM25 index + populate LMDB
    if (std::filesystem::exists(chunks_file)) {
        try {
            std::ifstream f(chunks_file);
            nlohmann::json chunks_data;
            f >> chunks_data;
            
            BM25Index bm25;
            vector_layer::MetadataStore metadata(lmdb_base_path_, book_id);
            int stored = 0;
            
            for (const auto& chunk : chunks_data["chunks"]) {
                int chunk_id = chunk["chunk_id"];
                std::string text = chunk["text"];
                bm25.add_document(chunk_id, text);
                
                // Also store in LMDB for retrieval
                std::string key = "chunk_" + std::to_string(chunk_id);
                if (metadata.put(key, chunk.dump())) {
                    stored++;
                }
            }
            bm25_indices_[book_id] = std::move(bm25);
            spdlog::info("Built BM25 index with {} docs, stored {} in LMDB", 
                         bm25_indices_[book_id].size(), stored);
        } catch (const std::exception& e) {
            spdlog::warn("Failed to build BM25 index: {}", e.what());
        }
    }
    
    loaded_books_.insert(book_id);
    spdlog::info("Book {} loaded successfully", book_id);
    return true;
}

grpc::Status GraphSearchServiceImpl::SearchGraph(
    grpc::ServerContext* context,
    const gnoril::datalayer::v1::SearchGraphRequest* request,
    gnoril::datalayer::v1::SearchGraphResponse* response) {

    const std::string& book_id = request->book_id();
    int top_k = request->top_k() > 0 ? request->top_k() : 5;
    std::string user_id = request->user_id();

    std::vector<float> query_vector(request->query_vector().begin(), 
                                     request->query_vector().end());
    
    if (query_vector.empty()) {
        spdlog::warn("Empty query vector");
        return grpc::Status::OK;
    }

    spdlog::info("SearchGraph: book_id={}, top_k={}, dim={}", 
                 book_id, top_k, query_vector.size());

    if (user_id.empty()) {
        return grpc::Status(grpc::StatusCode::INVALID_ARGUMENT, "user_id required");
    }
    
    if (!ensureBookLoaded(book_id, user_id)) {
        return grpc::Status(grpc::StatusCode::NOT_FOUND, "Book index not available");
    }

    // 1. Vector search - get top candidates
    auto vector_matches = vectors_.search(book_id, query_vector.data(), 
                                          static_cast<size_t>(top_k * 2));
    
    std::vector<std::pair<int, float>> vector_results;
    for (const auto& [idx, distance] : vector_matches) {
        vector_results.emplace_back(static_cast<int>(idx), 1.0f - distance);
    }

    // 2. If BM25 available, do hybrid search with RRF
    std::vector<std::pair<int, float>> final_results;
    auto bm25_it = bm25_indices_.find(book_id);
    
    if (bm25_it != bm25_indices_.end() && !bm25_it->second.empty()) {
        // For BM25, use text from top vector result as query proxy (reranking)
        // This approximates "find similar chunks by text" without explicit query text
        vector_layer::MetadataStore metadata(lmdb_base_path_, book_id, true);
        
        std::string bm25_query;
        if (!vector_results.empty()) {
            std::string key = "chunk_" + std::to_string(vector_results[0].first);
            std::string chunk_json = metadata.get(key);
            if (!chunk_json.empty()) {
                try {
                    auto j = nlohmann::json::parse(chunk_json);
                    bm25_query = j.value("text", "").substr(0, 200);  // Use first 200 chars
                } catch (...) {}
            }
        }
        
        if (!bm25_query.empty()) {
            auto bm25_results = bm25_it->second.search(bm25_query, top_k * 2);
            
            // RRF Fusion
            RRFFusion rrf;
            final_results = rrf.fuse(vector_results, bm25_results, top_k);
            spdlog::info("Hybrid search: vec={}, bm25={}, fused={}", 
                         vector_results.size(), bm25_results.size(), final_results.size());
        } else {
            final_results = vector_results;
        }
    } else {
        final_results = vector_results;
    }
    
    if (final_results.size() > static_cast<size_t>(top_k)) {
        final_results.resize(top_k);
    }

    // 3. Get chunk metadata from LMDB
    vector_layer::MetadataStore metadata(lmdb_base_path_, book_id, true);

    for (const auto& [chunk_idx, score] : final_results) {
        std::string key = "chunk_" + std::to_string(chunk_idx);
        std::string chunk_json = metadata.get(key);
        
        if (chunk_json.empty()) continue;
        
        auto* node_result = response->add_nodes();
        node_result->set_id(key);
        node_result->set_score(score);
        node_result->set_metadata_json(chunk_json);
    }

    spdlog::info("SearchGraph: {} chunks returned", response->nodes_size());
    return grpc::Status::OK;
}

grpc::Status GraphSearchServiceImpl::GetBookTOC(
    grpc::ServerContext* context,
    const gnoril::datalayer::v1::GetBookTOCRequest* request,
    gnoril::datalayer::v1::GetBookTOCResponse* response) {
    
    const std::string& book_id = request->id();
    const std::string user_id = "system"; // Simplified, ideally passed in context or request

    spdlog::info("GetBookTOC: book_id={}", book_id);

    // Ensure we can access the book's data (uses a default user_id if needed for GCS download, 
    // but here we assume index is available or we need to pass user_id in request.
    // However, metadata store path only needs book_id once local.)
    // For now, we assume the book is indexed locally or we'd need user_id to download it.
    // Since this is a read, we try to open it.
    
    // NOTE: ensureBookLoaded needs user_id to download from GCS. 
    // The current signature of GetBookTOCRequest in data-layer proto only has ID.
    // If the book isn't local, this might fail unless we already have it. 
    // In many flows, Search/Index happens first so it's likely there.
    // We try to open strictly.
    
    try {
        vector_layer::MetadataStore metadata(lmdb_base_path_, book_id, true);
        std::string toc_json = metadata.get("book:toc");
        
        if (toc_json.empty()) {
             // Fallback: Return empty or check if we should look elsewhere
             // If missing, it returns empty string which is valid proto (empty TOC)
        }
        
        response->set_toc_json(toc_json);
        return grpc::Status::OK;
        
    } catch (const std::exception& e) {
        spdlog::error("Failed to retrieve TOC: {}", e.what());
        return grpc::Status(grpc::StatusCode::INTERNAL, "Failed to retrieve TOC");
    }
}

grpc::Status GraphSearchServiceImpl::GetChapterSummaries(
    grpc::ServerContext* context,
    const gnoril::datalayer::v1::GetChapterSummariesRequest* request,
    gnoril::datalayer::v1::GetChapterSummariesResponse* response) {
    
    const std::string& book_id = request->book_id();
    spdlog::info("GetChapterSummaries: book_id={}", book_id);

    try {
        vector_layer::MetadataStore metadata(lmdb_base_path_, book_id, true);
        std::string summaries_json = metadata.get("book:summaries");
        
        if (!summaries_json.empty()) {
            auto j = nlohmann::json::parse(summaries_json);
            
            for (const auto& item : j) {
                auto* summary = response->add_summaries();
                
                // Handle "name" vs "chapter_name" (ingestion output "name")
                if (item.contains("name")) {
                    summary->set_chapter_name(item["name"]);
                } else {
                    summary->set_chapter_name(item.value("chapter_name", ""));
                }
                
                if (item.contains("sentence_start")) summary->set_sentence_start(item["sentence_start"]);
                if (item.contains("sentence_end")) summary->set_sentence_end(item["sentence_end"]);
                
                summary->set_summary_text(item.value("summary", ""));
                
                // New field: id
                if (item.contains("id")) {
                    summary->set_id(item["id"]);
                }
                
                if (item.contains("key_characters")) {
                    for (const auto& kp : item["key_characters"]) {
                        summary->add_key_characters(kp.get<std::string>());
                    }
                }
                
                if (item.contains("key_events")) {
                    for (const auto& ke : item["key_events"]) {
                        summary->add_key_events(ke.get<std::string>());
                    }
                }
            }
        }
        
        return grpc::Status::OK;
        
    } catch (const std::exception& e) {
        spdlog::error("Failed to retrieve summaries: {}", e.what());
        return grpc::Status(grpc::StatusCode::INTERNAL, "Failed to retrieve summaries");
    }
}

} // namespace search
