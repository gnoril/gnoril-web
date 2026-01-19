#include "gcs_storage.hpp"
#include <spdlog/spdlog.h>
#include <filesystem>
#include <fstream>

// Only include GCS SDK in production builds
#ifdef USE_GCS
#include <google/cloud/storage/client.h>
namespace gcs = google::cloud::storage;
#endif

namespace vector_layer {

GCSStorage::GCSStorage() {
    bucket_name_ = std::getenv("GCS_BUCKET_NAME") ? std::getenv("GCS_BUCKET_NAME") : "";
    enabled_ = !bucket_name_.empty();
    
    if (enabled_) {
        spdlog::info("GCS storage enabled, bucket: {}", bucket_name_);
    } else {
        spdlog::info("GCS storage disabled (GCS_BUCKET_NAME not set)");
    }
}

bool GCSStorage::upload_file(const std::string& local_path, 
                              const std::string& gcs_path) {
    if (!enabled_) {
        spdlog::debug("GCS disabled, skipping upload: {}", local_path);
        return true;  // Not an error, just skipped
    }

#ifdef USE_GCS
    try {
        auto client = gcs::Client();
        
        std::ifstream ifs(local_path, std::ios::binary);
        if (!ifs) {
            spdlog::error("Failed to open local file: {}", local_path);
            return false;
        }
        
        auto writer = client.WriteObject(bucket_name_, gcs_path);
        writer << ifs.rdbuf();
        writer.Close();
        
        auto metadata = std::move(writer).metadata();
        if (!metadata) {
            spdlog::error("GCS upload failed: {}", metadata.status().message());
            return false;
        }
        
        spdlog::info("Uploaded {} to gs://{}/{}", local_path, bucket_name_, gcs_path);
        return true;
    } catch (const std::exception& e) {
        spdlog::error("GCS upload exception: {}", e.what());
        return false;
    }
#else
    spdlog::warn("GCS SDK not compiled in, cannot upload");
    return false;
#endif
}

bool GCSStorage::download_file(const std::string& gcs_path,
                                const std::string& local_path) {
    if (!enabled_) {
        spdlog::debug("GCS disabled, skipping download: {}", gcs_path);
        return false;  // Can't download without GCS
    }

#ifdef USE_GCS
    try {
        auto client = gcs::Client();
        
        // Ensure parent directory exists
        std::filesystem::create_directories(std::filesystem::path(local_path).parent_path());
        
        auto reader = client.ReadObject(bucket_name_, gcs_path);
        if (!reader) {
            spdlog::error("GCS download failed: {}", reader.status().message());
            return false;
        }
        
        std::ofstream ofs(local_path, std::ios::binary);
        ofs << reader.rdbuf();
        ofs.close();
        
        spdlog::info("Downloaded gs://{}/{} to {}", bucket_name_, gcs_path, local_path);
        return true;
    } catch (const std::exception& e) {
        spdlog::error("GCS download exception: {}", e.what());
        return false;
    }
#else
    spdlog::warn("GCS SDK not compiled in, cannot download");
    return false;
#endif
}

bool GCSStorage::file_exists(const std::string& gcs_path) {
    if (!enabled_) return false;

#ifdef USE_GCS
    try {
        auto client = gcs::Client();
        auto metadata = client.GetObjectMetadata(bucket_name_, gcs_path);
        return metadata.ok();
    } catch (...) {
        return false;
    }
#else
    return false;
#endif
}

bool GCSStorage::upload_book_index(const std::string& book_id,
                                    const std::string& local_data_dir) {
    if (!enabled_) return true;  // Not an error

    std::string prefix = "indexes/" + book_id + "/";
    
    // Upload LMDB files (metadata)
    std::string lmdb_dir = local_data_dir + "/lmdb/" + book_id;
    if (std::filesystem::exists(lmdb_dir)) {
        for (const auto& entry : std::filesystem::directory_iterator(lmdb_dir)) {
            if (entry.is_regular_file()) {
                std::string filename = entry.path().filename().string();
                if (!upload_file(entry.path().string(), prefix + "lmdb/" + filename)) {
                    return false;
                }
            }
        }
    }
    
    // Upload vector index file
    std::string index_file = local_data_dir + "/index/" + book_id + ".usearch";
    if (std::filesystem::exists(index_file)) {
        if (!upload_file(index_file, prefix + "vectors.usearch")) {
            return false;
        }
    }
    
    spdlog::info("Uploaded book index for {} to GCS", book_id);
    return true;
}

bool GCSStorage::download_book_index(const std::string& book_id,
                                      const std::string& user_id,
                                      const std::string& local_data_dir) {
    if (!enabled_) {
        spdlog::error("Cannot download book index: GCS not enabled");
        return false;
    }

    // Vector index is stored at global path: indexes/{book_id}/vectors.usearch
    // Graph JSON is stored at user-specific path: uploads/{user_id}/{book_id}/
    std::string vector_prefix = "indexes/" + book_id + "/";
    
    // Download vector index
    std::string index_file = local_data_dir + "/index/" + book_id + ".usearch";
    if (!download_file(vector_prefix + "vectors.usearch", index_file)) {
        spdlog::warn("Vector index not found in GCS for book {} at {}", book_id, vector_prefix);
        return false;
    }
    
    // LMDB is ephemeral - will be rebuilt from graph JSON later
    
    spdlog::info("Downloaded book index for {} from GCS", book_id);
    return true;
}

} // namespace vector_layer
