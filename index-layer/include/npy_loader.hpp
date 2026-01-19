#pragma once

#include <string>
#include <cstddef>
#include <optional>

namespace vector_layer {

/**
 * Memory-mapped NPY file data
 * 
 * Uses mmap for zero-copy access to embedding data.
 * The mapped data stays valid as long as this object exists.
 */
class NpyData {
public:
    NpyData() = default;
    ~NpyData();
    
    // Disable copy (mmap resource)
    NpyData(const NpyData&) = delete;
    NpyData& operator=(const NpyData&) = delete;
    
    // Allow move
    NpyData(NpyData&& other) noexcept;
    NpyData& operator=(NpyData&& other) noexcept;

    // Get raw pointer to all data
    const float* data() const { return data_ptr_; }
    
    // Get pointer to specific vector
    const float* get_vector(size_t idx) const {
        if (idx >= num_vectors) return nullptr;
        return data_ptr_ + (idx * dimension);
    }

    size_t num_vectors = 0;   // Number of vectors (rows)
    size_t dimension = 0;     // Dimension per vector (cols)

private:
    friend std::optional<NpyData> load_npy(const std::string& path);
    
    void* mmap_ptr_ = nullptr;     // mmap base pointer
    size_t mmap_size_ = 0;         // Total mapped size
    const float* data_ptr_ = nullptr;  // Pointer to float data within mmap
    int fd_ = -1;                  // File descriptor
};

/**
 * Load NumPy .npy file using memory mapping (float32 only)
 * 
 * Supports:
 * - 2D arrays (num_vectors x dimension)
 * - Little-endian float32
 * 
 * The returned NpyData holds the mmap and must outlive any use of the data pointer.
 */
std::optional<NpyData> load_npy(const std::string& path);

} // namespace vector_layer
