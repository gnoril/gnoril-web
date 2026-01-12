#include "graph_service.hpp"
#include "graph_loader.hpp"
#include "npy_loader.hpp"
#include <map>
#include <set>
#include <tuple>
#include <spdlog/spdlog.h>
#include <nlohmann/json.hpp>

namespace indexer {

GraphIngestionServiceImpl::GraphIngestionServiceImpl(
    MetadataStore& metadata, VectorIndex& vectors)
    : metadata_(metadata), vectors_(vectors) {}

grpc::Status GraphIngestionServiceImpl::IndexGraph(
    grpc::ServerContext* context,
    const gnoril::datalayer::v1::IndexGraphRequest* request,
    gnoril::datalayer::v1::IndexGraphResponse* response) {
    
    const std::string& book_id = request->book_id();
    const std::string& user_id = request->user_id();
    const std::string& title = request->title();
    const std::string& graph_path = request->graph_path();
    const std::string& embeddings_path = request->embeddings_path();

    spdlog::info("IndexGraph: book_id={}, title={}", book_id, title);
    spdlog::info("  graph_path: {}", graph_path);
    spdlog::info("  embeddings_path: {}", embeddings_path);

    // 1. Load graph JSON
    auto graph_opt = load_graph(graph_path);
    if (!graph_opt) {
        response->set_success(false);
        response->set_error_message("Failed to load graph file");
        return grpc::Status::OK;
    }
    auto& graph = *graph_opt;

    // 2. Load embeddings NPY
    auto npy_opt = load_npy(embeddings_path);
    if (!npy_opt) {
        response->set_success(false);
        response->set_error_message("Failed to load embeddings file");
        return grpc::Status::OK;
    }
    auto& npy = *npy_opt;

    spdlog::info("Loaded {} nodes, {} embeddings (dim={})", 
                 graph.nodes.size(), npy.num_vectors, npy.dimension);

    // 3. Store node metadata in LMDB using nlohmann/json for safe serialization
    int nodes_stored = 0;
    for (const auto& node : graph.nodes) {
        // Build JSON object with proper escaping
        nlohmann::json meta_json;
        meta_json["id"] = node.id;
        meta_json["type"] = node.type;
        meta_json["text"] = node.text;
        
        if (node.sentence_idx >= 0) {
            meta_json["sentence_idx"] = node.sentence_idx;
        }
        
        // Parse and merge the metadata_json from graph_loader
        if (!node.metadata_json.empty() && node.metadata_json != "{}") {
            try {
                auto extra = nlohmann::json::parse(node.metadata_json);
                for (auto& [key, value] : extra.items()) {
                    meta_json[key] = value;
                }
            } catch (const nlohmann::json::exception& e) {
                spdlog::warn("Failed to parse node metadata: {}", e.what());
            }
        }

        std::string full_metadata = meta_json.dump();

        if (metadata_.put(book_id, node.id, full_metadata)) {
            nodes_stored++;
        }
    }

    spdlog::info("Stored {} node metadata entries in LMDB", nodes_stored);

    // 4. Build adjacency lists from edges and store in LMDB
    std::map<std::string, nlohmann::json> adjacency_lists;
    for (const auto& edge : graph.edges) {
        nlohmann::json edge_entry;
        edge_entry["target"] = edge.target_id;
        edge_entry["relation"] = edge.relation;
        edge_entry["confidence"] = edge.confidence;
        
        adjacency_lists[edge.source_id].push_back(edge_entry);
    }

    int edges_stored = 0;
    for (const auto& [source_id, edges_json] : adjacency_lists) {
        if (metadata_.put_edges(book_id, source_id, edges_json.dump())) {
            edges_stored++;
        }
    }
    spdlog::info("Stored {} adjacency lists in LMDB", edges_stored);

    // 4. Extract sentence_idxs from Vs nodes for vector indexing
    std::vector<size_t> sentence_idxs;
    for (const auto& node : graph.nodes) {
        if (node.type == "Vs" && node.sentence_idx >= 0) {
            sentence_idxs.push_back(static_cast<size_t>(node.sentence_idx));
        }
    }

    // Validate alignment: NPY row count should match sentence node count
    if (npy.num_vectors > 0 && sentence_idxs.size() != npy.num_vectors) {
        spdlog::warn("Vector count mismatch: {} in NPY, {} Vs nodes with sentence_idx",
                     npy.num_vectors, sentence_idxs.size());
        // Fall back to 0..N-1 if graph doesn't have explicit indices
        if (sentence_idxs.empty()) {
            for (size_t i = 0; i < npy.num_vectors; ++i) {
                sentence_idxs.push_back(i);
            }
        }
    }

    // 5. Add vectors to USearch index with explicit sentence indices
    if (!sentence_idxs.empty()) {
        if (!vectors_.add_vectors(book_id, npy.data(), sentence_idxs)) {
            response->set_success(false);
            response->set_error_message("Failed to add vectors to index");
            return grpc::Status::OK;
        }

        // Persist index
        vectors_.save(book_id);
    }

    // 5. Build response
    response->set_success(true);
    response->set_nodes_indexed(nodes_stored);
    response->set_edges_indexed(static_cast<int>(graph.edges.size()));

    spdlog::info("IndexGraph complete: {} nodes, {} edges indexed",
                 nodes_stored, graph.edges.size());

    return grpc::Status::OK;
}

grpc::Status GraphIngestionServiceImpl::SearchGraph(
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

} // namespace indexer
