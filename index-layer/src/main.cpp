#include <grpcpp/grpcpp.h>
#include <spdlog/spdlog.h>
#include <spdlog/sinks/stdout_color_sinks.h>
#include <atomic>
#include <csignal>
#include <memory>
#include <filesystem>

#include "graph_service.hpp"
#include "metadata_store.hpp"
#include "vector_index.hpp"

using namespace vector_layer;

std::unique_ptr<grpc::Server> server;
std::atomic<bool> shutdown_requested{false};

void signal_handler(int signal) {
    // Async-signal-safe: only set atomic flag, no logging or mutex operations
    shutdown_requested.store(true);
    if (server) {
        server->Shutdown();
    }
}

int main(int argc, char** argv) {
    // Setup logging
    auto console = spdlog::stdout_color_mt("console");
    spdlog::set_default_logger(console);
    spdlog::set_level(spdlog::level::info);
    spdlog::set_pattern("[%Y-%m-%d %H:%M:%S.%e] [%^%l%$] %v");

    spdlog::info("Starting index-layer service...");

    // Configuration from environment
    const char* port_env = std::getenv("GRPC_PORT");
    std::string port = port_env ? port_env : "50052";

    const char* data_path_env = std::getenv("DATA_PATH");
    std::string data_path = data_path_env ? data_path_env : "/app/data";

    const char* dim_env = std::getenv("VECTOR_DIMENSION");
    size_t dimension = dim_env ? std::stoull(dim_env) : 512;

    spdlog::info("Config: port={}, data_path={}, dim={}", port, data_path, dimension);

    // Initialize stores
    std::string lmdb_path = data_path + "/lmdb";
    std::string index_path = data_path + "/index";

    // Ensure directories exist
    try {
        std::filesystem::create_directories(lmdb_path);
        std::filesystem::create_directories(index_path);
    } catch (const std::exception& e) {
        spdlog::error("Failed to create data directories: {}", e.what());
        return 1;
    }

    // Initialize vector index (shared across books)
    VectorIndex vectors(index_path, dimension);

    // Create gRPC service (MetadataStore instances created per-request)
    GraphIndexingServiceImpl service(lmdb_path, vectors);

    // Build server
    std::string server_address = "0.0.0.0:" + port;
    
    grpc::ServerBuilder builder;
    builder.AddListeningPort(server_address, grpc::InsecureServerCredentials());
    builder.RegisterService(&service);
    
    // Set max message size (100MB for large graphs)
    builder.SetMaxReceiveMessageSize(100 * 1024 * 1024);
    builder.SetMaxSendMessageSize(100 * 1024 * 1024);

    server = builder.BuildAndStart();
    if (!server) {
        spdlog::error("Failed to start server on {}", server_address);
        return 1;
    }

    spdlog::info("Server listening on {}", server_address);

    // Setup signal handlers
    std::signal(SIGINT, signal_handler);
    std::signal(SIGTERM, signal_handler);

    // Wait for shutdown
    server->Wait();

    if (shutdown_requested.load()) {
        spdlog::info("Server stopped gracefully (signal received)");
    } else {
        spdlog::info("Server stopped");
    }
    return 0;
}
