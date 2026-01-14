#include "graph_service.hpp"
#include "graph_loader.hpp"
#include "npy_loader.hpp"
#include "gcs_storage.hpp"
#include <map>
#include <set>
#include <tuple>
#include <spdlog/spdlog.h>
#include <nlohmann/json.hpp>
#include <filesystem>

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
    const std::string& graph_path_req = request->graph_path();
    const std::string& embeddings_path_req = request->embeddings_path();

    spdlog::info("IndexGraph: book_id={}, title={}", book_id, title);
    spdlog::info("  graph_path: {}", graph_path_req);
    spdlog::info("  embeddings_path: {}", embeddings_path_req);

    // Prepare for GCS download if needed
    GCSStorage gcs;
    std::string local_graph_path = graph_path_req;
    std::string local_embeddings_path = embeddings_path_req;
    std::vector<std::string> temp_files;

    // Helper to download if GCS URI
    auto prepare_path = [&](const std::string& input_path, std::string& output_path) -> bool {
        if (input_path.rfind("gs://", 0) == 0) {
            std::string filename = std::filesystem::path(input_path).filename().string();
            // Use local temporary path
            std::string temp_path = "/tmp/" + book_id + "_" + filename;
            
            spdlog::info("Downloading input from GCS: {} -> {}", input_path, temp_path);
            if (gcs.download_file_from_uri(input_path, temp_path)) {
                output_path = temp_path;
                temp_files.push_back(temp_path);
                return true;
            } else {
                spdlog::error("Failed to download input from GCS: {}", input_path);
                return false;
            }
        }
        output_path = input_path;
        return true;
    };

    if (!prepare_path(graph_path_req, local_graph_path)) {
        response->set_success(false);
        response->set_error_message("Failed to download graph file from GCS");
        return grpc::Status::OK;
    }

    if (!prepare_path(embeddings_path_req, local_embeddings_path)) {
        response->set_success(false);
        response->set_error_message("Failed to download embeddings file from GCS");
        return grpc::Status::OK;
    }

    // 1. Load graph JSON
    auto graph_opt = load_graph(local_graph_path);
    if (!graph_opt) {
        // Cleanup temp files
        for (const auto& f : temp_files) std::filesystem::remove(f);
        response->set_success(false);
        response->set_error_message("Failed to load graph file");
        return grpc::Status::OK;
    }
    auto& graph = *graph_opt;

    // 2. Load embeddings NPY
    auto npy_opt = load_npy(local_embeddings_path);
    if (!npy_opt) {
        // Cleanup temp files
        for (const auto& f : temp_files) std::filesystem::remove(f);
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
            // Cleanup temp files
            for (const auto& f : temp_files) std::filesystem::remove(f);
            response->set_success(false);
            response->set_error_message("Failed to add vectors to index");
            return grpc::Status::OK;
        }

        // Persist index
        vectors_.save(book_id);
    }

    // 7. Upload index files to GCS for cpp-search to consume (if GCS enabled)
    {
        // GCSStorage gcs; // Already instantiated
        if (gcs.is_enabled()) {
            std::string data_path = std::getenv("DATA_PATH") ? std::getenv("DATA_PATH") : "/app/data";
            if (!gcs.upload_book_index(book_id, data_path)) {
                spdlog::warn("Failed to upload index to GCS - cpp-search may not be able to access this book");
                // Don't fail the entire operation - local index is saved
            }
        }
    }

    // Cleanup temp files (inputs)
    for (const auto& f : temp_files) {
        std::error_code ec;
        if (std::filesystem::remove(f, ec)) {
            spdlog::debug("Removed temp file: {}", f);
        } else {
            spdlog::warn("Failed to remove temp file {}: {}", f, ec.message());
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
