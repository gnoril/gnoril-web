#include "search_service.hpp"
#include "graph_loader.hpp"
#include "npy_loader.hpp"
#include "gcs_storage.hpp"
#include <map>
#include <set>
#include <tuple>
#include <filesystem>
#include <spdlog/spdlog.h>
#include <nlohmann/json.hpp>

namespace search {

GraphSearchServiceImpl::GraphSearchServiceImpl(
    MetadataStore& metadata, VectorIndex& vectors)
    : metadata_(metadata), vectors_(vectors) {}

bool GraphSearchServiceImpl::ensureBookLoaded(const std::string& book_id) {
    if (loaded_books_.count(book_id)) {
        return true;
    }
    
    spdlog::info("Loading book {} from storage...", book_id);
    
    // Check if already loaded in vector index
    if (vectors_.has_book(book_id)) {
        loaded_books_.insert(book_id);
        return true;
    }
    
    std::string data_dir = std::getenv("DATA_DIR") ? std::getenv("DATA_DIR") : "/app/data";
    std::string index_file = data_dir + "/index/" + book_id + ".usearch";
    
    // If file doesn't exist locally, try downloading from GCS
    if (!std::filesystem::exists(index_file)) {
        indexer::GCSStorage gcs;
        if (gcs.is_enabled()) {
            spdlog::info("Index not found locally, downloading from GCS...");
            if (!gcs.download_book_index(book_id, data_dir)) {
                spdlog::error("Failed to download index for book {} from GCS", book_id);
                return false;
            }
        } else {
            spdlog::error("Index not found locally and GCS not enabled for book {}", book_id);
            return false;
        }
    }
    
    // Load vector index from disk
    if (!vectors_.load(book_id, index_file)) {
        spdlog::error("Failed to load vector index for book {}", book_id);
        return false;
    }
    
    loaded_books_.insert(book_id);
    spdlog::info("Successfully loaded book {}", book_id);
    return true;
}

grpc::Status GraphSearchServiceImpl::SearchGraph(
    grpc::ServerContext* context,
    const gnoril::datalayer::v1::SearchGraphRequest* request,
    gnoril::datalayer::v1::SearchGraphResponse* response) {

    const std::string& book_id = request->book_id();
    int top_k = request->top_k() > 0 ? request->top_k() : 5;
    int graph_hops = request->graph_hops() >= 0 ? request->graph_hops() : 1;

    // Convert repeated float to vector
    std::vector<float> query_vector(request->query_vector().begin(), 
                                     request->query_vector().end());
    
    if (query_vector.empty()) {
        spdlog::warn("SearchGraph: empty query vector");
        return grpc::Status::OK;
    }

    spdlog::info("SearchGraph: book_id={}, top_k={}, hops={}, dim={}",
                 book_id, top_k, graph_hops, query_vector.size());

    // Ensure book is loaded (lazy load from GCS if needed)
    if (!ensureBookLoaded(book_id)) {
        return grpc::Status(grpc::StatusCode::NOT_FOUND, "Book index not available");
    }

    // 1. Vector similarity search
    auto matches = vectors_.search(book_id, query_vector.data(), static_cast<size_t>(top_k));
    
    if (matches.empty()) {
        spdlog::info("SearchGraph: no vector matches found");
        return grpc::Status::OK;
    }

    // Track nodes to include (start with vector matches)
    std::set<std::string> visited_nodes;
    std::vector<std::pair<std::string, float>> nodes_to_process;
    
    // Convert sentence_idx to node_id (sent_{idx})
    for (const auto& [sentence_idx, distance] : matches) {
        std::string node_id = "sent_" + std::to_string(sentence_idx);
        visited_nodes.insert(node_id);
        nodes_to_process.emplace_back(node_id, 1.0f - distance);  // Convert distance to similarity
    }

    // 2. Graph traversal for context expansion
    std::vector<std::tuple<std::string, std::string, std::string>> edge_results;  // source, target, relation
    
    for (int hop = 0; hop < graph_hops; ++hop) {
        std::vector<std::pair<std::string, float>> next_level;
        
        for (const auto& [node_id, score] : nodes_to_process) {
            // Get outgoing edges for this node
            std::string edges_json = metadata_.get_edges(book_id, node_id);
            if (edges_json.empty()) continue;
            
            try {
                auto edges = nlohmann::json::parse(edges_json);
                for (const auto& edge : edges) {
                    std::string target = edge["target"].get<std::string>();
                    std::string relation = edge.value("relation", "");
                    
                    // Record the edge
                    edge_results.emplace_back(node_id, target, relation);
                    
                    // Add target to next level if not visited
                    if (visited_nodes.find(target) == visited_nodes.end()) {
                        visited_nodes.insert(target);
                        // Decay score with each hop
                        next_level.emplace_back(target, score * 0.8f);
                    }
                }
            } catch (const nlohmann::json::exception& e) {
                spdlog::warn("Failed to parse edges for {}: {}", node_id, e.what());
            }
        }
        
        nodes_to_process = std::move(next_level);
    }

    // 3. Build response - fetch metadata for all visited nodes
    std::map<std::string, float> node_scores;
    for (const auto& [sentence_idx, distance] : matches) {
        std::string node_id = "sent_" + std::to_string(sentence_idx);
        node_scores[node_id] = 1.0f - distance;
    }

    for (const auto& node_id : visited_nodes) {
        std::string metadata = metadata_.get(book_id, node_id);
        if (metadata.empty()) continue;
        
        auto* node_result = response->add_nodes();
        node_result->set_id(node_id);
        node_result->set_score(node_scores.count(node_id) ? node_scores[node_id] : 0.5f);
        node_result->set_metadata_json(metadata);
    }

    // Add edges
    for (const auto& [source, target, relation] : edge_results) {
        auto* edge_result = response->add_edges();
        edge_result->set_source(source);
        edge_result->set_target(target);
        edge_result->set_relation(relation);
    }

    spdlog::info("SearchGraph complete: {} nodes, {} edges returned",
                 response->nodes_size(), response->edges_size());

    return grpc::Status::OK;
}

} // namespace search
