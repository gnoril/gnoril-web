#include <iostream>
#include <string>
#include <grpcpp/grpcpp.h>
#include <spdlog/spdlog.h>

#include "search_service.hpp"
#include "metadata_store.hpp"
#include "vector_index.hpp"

int main(int argc, char** argv) {
    spdlog::set_level(spdlog::level::info);
    spdlog::info("Starting retrieval-layer service...");

    // Get port from environment or use default
    std::string port = std::getenv("PORT") ? std::getenv("PORT") : "50053";
    std::string server_address = "0.0.0.0:" + port;

    // Initialize storage paths from environment
    std::string data_dir = std::getenv("DATA_DIR") ? std::getenv("DATA_DIR") : "/app/data";
    std::string lmdb_path = data_dir + "/lmdb";  // Base path for per-book databases

    spdlog::info("Data directory: {}", data_dir);
    spdlog::info("LMDB base path: {}", lmdb_path);

    // Initialize vector index (shared across books)
    std::string index_path = data_dir + "/index";
    vector_layer::VectorIndex vectors(index_path, 512);  // Jina v2 small dimension

    // Create gRPC service (MetadataStore instances created per-request)
    search::GraphSearchServiceImpl search_service(lmdb_path, vectors);

    // Build and start server
    grpc::ServerBuilder builder;
    builder.AddListeningPort(server_address, grpc::InsecureServerCredentials());
    builder.RegisterService(&search_service);

    std::unique_ptr<grpc::Server> server(builder.BuildAndStart());
    spdlog::info("retrieval-layer gRPC server listening on {}", server_address);
    
    server->Wait();
    return 0;
}
