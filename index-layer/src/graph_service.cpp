#include "graph_service.hpp"
#include "metadata_store.hpp"
#include "npy_loader.hpp"
#include "gcs_storage.hpp"
#include <map>
#include <spdlog/spdlog.h>
#include <nlohmann/json.hpp>
#include <filesystem>
#include <fstream>

namespace vector_layer {

GraphIndexingServiceImpl::GraphIndexingServiceImpl(
    const std::string& lmdb_base_path, VectorIndex& vectors)
    : lmdb_base_path_(lmdb_base_path), vectors_(vectors) {}

grpc::Status GraphIndexingServiceImpl::IndexGraph(
    grpc::ServerContext* context,
    const gnoril::datalayer::v1::IndexGraphRequest* request,
    gnoril::datalayer::v1::IndexGraphResponse* response) {
    
    const std::string& book_id = request->book_id();
    const std::string& user_id = request->user_id();
    // graph_path now contains chunks.json path
    const std::string& chunks_path_req = request->graph_path();
    const std::string& embeddings_path_req = request->embeddings_path();
    int num_chunks = request->total_nodes();

    spdlog::info("IndexGraph: book_id={}, num_chunks={}", book_id, num_chunks);
    spdlog::info("  chunks_path: {}", chunks_path_req);
    spdlog::info("  embeddings_path: {}", embeddings_path_req);

    // Create per-book metadata store
    MetadataStore metadata(lmdb_base_path_, book_id);

    // Prepare for GCS download
    GCSStorage gcs;
    std::string local_chunks_path = chunks_path_req;
    std::string local_embeddings_path = embeddings_path_req;
    std::vector<std::string> temp_files;

    // Helper to download if GCS URI
    auto prepare_path = [&](const std::string& input_path, std::string& output_path) -> bool {
        if (input_path.rfind("gs://", 0) == 0) {
            std::string filename = std::filesystem::path(input_path).filename().string();
            std::string temp_path = "/tmp/" + book_id + "_" + filename;
            
            spdlog::info("Downloading from GCS: {} -> {}", input_path, temp_path);
            if (gcs.download_file_from_uri(input_path, temp_path)) {
                output_path = temp_path;
                temp_files.push_back(temp_path);
                return true;
            } else {
                spdlog::error("Failed to download from GCS: {}", input_path);
                return false;
            }
        }
        output_path = input_path;
        return true;
    };

    if (!prepare_path(chunks_path_req, local_chunks_path)) {
        response->set_success(false);
        response->set_error_message("Failed to download chunks file");
        return grpc::Status::OK;
    }

    if (!prepare_path(embeddings_path_req, local_embeddings_path)) {
        response->set_success(false);
        response->set_error_message("Failed to download embeddings file");
        return grpc::Status::OK;
    }

    // 1. Load chunks JSON
    nlohmann::json chunks_data;
    try {
        std::ifstream f(local_chunks_path);
        if (!f) {
            throw std::runtime_error("Cannot open file");
        }
        f >> chunks_data;
    } catch (const std::exception& e) {
        spdlog::error("Failed to load chunks JSON: {}", e.what());
        for (const auto& f : temp_files) std::filesystem::remove(f);
        response->set_success(false);
        response->set_error_message("Failed to load chunks file");
        return grpc::Status::OK;
    }

    // 2. Load embeddings NPY
    auto npy_opt = load_npy(local_embeddings_path);
    if (!npy_opt) {
        for (const auto& f : temp_files) std::filesystem::remove(f);
        response->set_success(false);
        response->set_error_message("Failed to load embeddings file");
        return grpc::Status::OK;
    }
    auto& npy = *npy_opt;

    auto chunks = chunks_data["chunks"];
    spdlog::info("Loaded {} chunks, {} embeddings (dim={})", 
                 chunks.size(), npy.num_vectors, npy.dimension);

    // 3. Store chunk metadata in LMDB
    int chunks_stored = 0;
    for (const auto& chunk : chunks) {
        int chunk_id = chunk["chunk_id"];
        std::string key = "chunk_" + std::to_string(chunk_id);
        
        // Store the full chunk data as JSON
        if (metadata.put(key, chunk.dump())) {
            chunks_stored++;
        }
    }
    spdlog::info("Stored {} chunk metadata entries in LMDB", chunks_stored);

    // 3b. Store TOC and Summaries
    // 3b. Store TOC and Summaries
    if (chunks_data.contains("toc")) {
        metadata.put("book:toc", chunks_data["toc"].dump());
        spdlog::info("Stored TOC in LMDB");
    }
    
    // Handle rename: summaries -> chapter_details
    if (chunks_data.contains("chapter_details")) {
        metadata.put("book:summaries", chunks_data["chapter_details"].dump());
        spdlog::info("Stored Chapter Summaries (chapter_details) in LMDB");
    } else if (chunks_data.contains("summaries")) {
        metadata.put("book:summaries", chunks_data["summaries"].dump());
        spdlog::info("Stored Chapter Summaries (legacy) in LMDB");
    }
    
    // Store book metadata
    if (chunks_data.contains("book_meta")) {
        metadata.put("book:meta", chunks_data["book_meta"].dump());
        spdlog::info("Stored Book Meta in LMDB");
    }


    // 4. Build vector index from chunk embeddings
    std::vector<size_t> chunk_indices;
    for (size_t i = 0; i < npy.num_vectors; ++i) {
        chunk_indices.push_back(i);
    }

    if (!chunk_indices.empty()) {
        if (!vectors_.add_vectors(book_id, npy.data(), chunk_indices)) {
            for (const auto& f : temp_files) std::filesystem::remove(f);
            response->set_success(false);
            response->set_error_message("Failed to add vectors to index");
            return grpc::Status::OK;
        }
        vectors_.save(book_id);
    }

    // 5. Upload index to GCS
    if (gcs.is_enabled()) {
        std::string data_path = std::getenv("DATA_PATH") ? std::getenv("DATA_PATH") : "/app/data";
        
        // Copy chunks JSON for retrieval-layer to access
        std::string chunks_dir = data_path + "/chunks";
        std::filesystem::create_directories(chunks_dir);
        std::string target_chunks_file = chunks_dir + "/" + book_id + "_chunks.json";
        std::error_code ec;
        std::filesystem::copy_file(local_chunks_path, target_chunks_file, 
            std::filesystem::copy_options::overwrite_existing, ec);
        
        if (!gcs.upload_book_index(book_id, data_path)) {
            spdlog::warn("Failed to upload index to GCS");
        }
    }

    // Cleanup temp files
    for (const auto& f : temp_files) {
        std::error_code ec;
        std::filesystem::remove(f, ec);
    }

    response->set_success(true);
    response->set_nodes_indexed(chunks_stored);
    response->set_edges_indexed(0);

    spdlog::info("IndexGraph complete: {} chunks indexed", chunks_stored);
    return grpc::Status::OK;
}

} // namespace vector_layer
