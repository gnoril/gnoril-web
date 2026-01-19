#include "npy_loader.hpp"
#include <cstring>
#include <fcntl.h>
#include <sys/mman.h>
#include <sys/stat.h>
#include <unistd.h>
#include <spdlog/spdlog.h>

namespace vector_layer {

// NPY file format: https://numpy.org/doc/stable/reference/generated/numpy.lib.format.html
// Magic: \x93NUMPY
// Version: 1 byte major, 1 byte minor
// Header length: 2 bytes (v1) or 4 bytes (v2+)
// Header: ASCII dict with dtype, shape, etc.

NpyData::~NpyData() {
    if (mmap_ptr_ != nullptr && mmap_ptr_ != MAP_FAILED) {
        munmap(mmap_ptr_, mmap_size_);
    }
    if (fd_ >= 0) {
        close(fd_);
    }
}

NpyData::NpyData(NpyData&& other) noexcept
    : num_vectors(other.num_vectors),
      dimension(other.dimension),
      mmap_ptr_(other.mmap_ptr_),
      mmap_size_(other.mmap_size_),
      data_ptr_(other.data_ptr_),
      fd_(other.fd_) {
    other.mmap_ptr_ = nullptr;
    other.mmap_size_ = 0;
    other.data_ptr_ = nullptr;
    other.fd_ = -1;
    other.num_vectors = 0;
    other.dimension = 0;
}

NpyData& NpyData::operator=(NpyData&& other) noexcept {
    if (this != &other) {
        // Clean up current resources
        if (mmap_ptr_ != nullptr && mmap_ptr_ != MAP_FAILED) {
            munmap(mmap_ptr_, mmap_size_);
        }
        if (fd_ >= 0) {
            close(fd_);
        }
        
        // Move from other
        num_vectors = other.num_vectors;
        dimension = other.dimension;
        mmap_ptr_ = other.mmap_ptr_;
        mmap_size_ = other.mmap_size_;
        data_ptr_ = other.data_ptr_;
        fd_ = other.fd_;
        
        other.mmap_ptr_ = nullptr;
        other.mmap_size_ = 0;
        other.data_ptr_ = nullptr;
        other.fd_ = -1;
        other.num_vectors = 0;
        other.dimension = 0;
    }
    return *this;
}

std::optional<NpyData> load_npy(const std::string& path) {
    int fd = open(path.c_str(), O_RDONLY);
    if (fd < 0) {
        spdlog::error("Failed to open NPY file: {}", path);
        return std::nullopt;
    }

    // Get file size
    struct stat st;
    if (fstat(fd, &st) < 0) {
        spdlog::error("Failed to stat NPY file: {}", path);
        close(fd);
        return std::nullopt;
    }
    size_t file_size = static_cast<size_t>(st.st_size);

    // Memory map the file
    void* mmap_ptr = mmap(nullptr, file_size, PROT_READ, MAP_PRIVATE, fd, 0);
    if (mmap_ptr == MAP_FAILED) {
        spdlog::error("Failed to mmap NPY file: {}", path);
        close(fd);
        return std::nullopt;
    }

    const uint8_t* data = static_cast<const uint8_t*>(mmap_ptr);
    size_t offset = 0;

    // Read magic
    if (file_size < 10 || std::memcmp(data, "\x93NUMPY", 6) != 0) {
        spdlog::error("Invalid NPY magic: {}", path);
        munmap(mmap_ptr, file_size);
        close(fd);
        return std::nullopt;
    }
    offset += 6;

    // Read version
    uint8_t major = data[offset++];
    uint8_t minor = data[offset++];
    (void)minor;  // Unused

    // Read header length
    uint32_t header_len;
    if (major == 1) {
        header_len = *reinterpret_cast<const uint16_t*>(data + offset);
        offset += 2;
    } else {
        header_len = *reinterpret_cast<const uint32_t*>(data + offset);
        offset += 4;
    }

    // Parse header to extract shape
    std::string header(reinterpret_cast<const char*>(data + offset), header_len);
    offset += header_len;

    size_t num_vectors = 0;
    size_t dimension = 0;

    // Find shape tuple
    auto shape_pos = header.find("'shape':");
    if (shape_pos == std::string::npos) {
        spdlog::error("No shape in NPY header");
        munmap(mmap_ptr, file_size);
        close(fd);
        return std::nullopt;
    }

    // Find opening paren
    auto paren_start = header.find('(', shape_pos);
    auto paren_end = header.find(')', paren_start);
    if (paren_start == std::string::npos || paren_end == std::string::npos) {
        spdlog::error("Invalid shape in NPY header");
        munmap(mmap_ptr, file_size);
        close(fd);
        return std::nullopt;
    }

    std::string shape_str = header.substr(paren_start + 1, paren_end - paren_start - 1);
    
    // Parse shape tuple
    auto comma = shape_str.find(',');
    if (comma != std::string::npos) {
        num_vectors = std::stoull(shape_str.substr(0, comma));
        std::string dim_str = shape_str.substr(comma + 1);
        // Trim whitespace
        dim_str.erase(0, dim_str.find_first_not_of(" "));
        dim_str.erase(dim_str.find_last_not_of(" ,") + 1);
        if (!dim_str.empty()) {
            dimension = std::stoull(dim_str);
        }
    } else {
        // 1D array
        num_vectors = std::stoull(shape_str);
        dimension = 1;
    }

    // Verify dtype is float32
    if (header.find("'<f4'") == std::string::npos && 
        header.find("'float32'") == std::string::npos) {
        spdlog::warn("NPY dtype may not be float32, proceeding anyway");
    }

    // Verify we have enough data
    size_t expected_data_size = num_vectors * dimension * sizeof(float);
    if (offset + expected_data_size > file_size) {
        spdlog::error("NPY file too small for declared shape");
        munmap(mmap_ptr, file_size);
        close(fd);
        return std::nullopt;
    }

    // Build result with mmap
    NpyData result;
    result.num_vectors = num_vectors;
    result.dimension = dimension;
    result.mmap_ptr_ = mmap_ptr;
    result.mmap_size_ = file_size;
    result.data_ptr_ = reinterpret_cast<const float*>(data + offset);
    result.fd_ = fd;

    spdlog::info("Loaded NPY (mmap): {} vectors x {} dim, {} MB", 
                 num_vectors, dimension, 
                 (num_vectors * dimension * sizeof(float)) / (1024 * 1024));
    
    return result;
}

} // namespace vector_layer
