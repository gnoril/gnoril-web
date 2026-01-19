#pragma once

#include <string>
#include <optional>

namespace vector_layer {

// GCS storage helper for uploading/downloading index files
// Uses GOOGLE_APPLICATION_CREDENTIALS for authentication
class GCSStorage {
public:
    GCSStorage();
    
    // Upload local file to GCS
    // Returns true on success
    bool upload_file(const std::string& local_path, 
                     const std::string& gcs_path);
    
    // Download file from GCS to local path
    // Returns true on success
    bool download_file(const std::string& gcs_path,
                       const std::string& local_path);
    
    // Download a file given a full gs:// URI (ignores bucket_name_ internal setting)
    bool download_file_from_uri(const std::string& gs_uri,
                                const std::string& local_path);
    
    // Check if file exists in GCS
    bool file_exists(const std::string& gcs_path);
    
    // Upload all index files for a book
    bool upload_book_index(const std::string& book_id,
                           const std::string& local_data_dir);
    
    // Download all index files for a book
    bool download_book_index(const std::string& book_id,
                             const std::string& local_data_dir);
    
    bool is_enabled() const { return enabled_; }

private:
    std::string bucket_name_;
    bool enabled_;
};

} // namespace vector_layer
