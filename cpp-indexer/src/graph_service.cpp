#include "graph_service.hpp"
#include "graph_loader.hpp"
#include "npy_loader.hpp"
#include "gcs_storage.hpp"
#include <map>
#include <set>
#include <tuple>
#include <spdlog/spdlog.h>
#include <nlohmann/json.hpp>

namespace indexer {

GraphIndexingServiceImpl::GraphIndexingServiceImpl(
    MetadataStore& metadata, VectorIndex& vectors)
    : metadata_(metadata), vectors_(vectors) {}

grpc::Status GraphIndexingServiceImpl::IndexGraph(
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

    // 5. Extract sentence_idxs from Vs nodes for vector indexing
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

    // 6. Add vectors to USearch index with explicit sentence indices
    if (!sentence_idxs.empty()) {
        if (!vectors_.add_vectors(book_id, npy.data(), sentence_idxs)) {
            response->set_success(false);
            response->set_error_message("Failed to add vectors to index");
            return grpc::Status::OK;
        }

        // Persist index
        vectors_.save(book_id);
    }

    // 7. Upload index files to GCS for cpp-search to consume (if GCS enabled)
    {
        GCSStorage gcs;
        if (gcs.is_enabled()) {
            std::string data_path = std::getenv("DATA_PATH") ? std::getenv("DATA_PATH") : "/app/data";
            if (!gcs.upload_book_index(book_id, data_path)) {
                spdlog::warn("Failed to upload index to GCS - cpp-search may not be able to access this book");
                // Don't fail the entire operation - local index is saved
            }
        }
    }

    // 8. Build response
    response->set_success(true);
    response->set_nodes_indexed(nodes_stored);
    response->set_edges_indexed(static_cast<int>(graph.edges.size()));

    spdlog::info("IndexGraph complete: {} nodes, {} edges indexed",
                 nodes_stored, graph.edges.size());

    return grpc::Status::OK;
}

} // namespace indexer
