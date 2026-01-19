cmake_minimum_required(VERSION 3.20)
project(retrieval_layer VERSION 1.0.0 LANGUAGES CXX)

set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_EXPORT_COMPILE_COMMANDS ON)

# GCS support option (enabled in production)
option(USE_GCS "Enable Google Cloud Storage support" OFF)

# Find dependencies
find_package(Threads REQUIRED)
find_package(Protobuf CONFIG REQUIRED)
find_package(gRPC CONFIG REQUIRED)
find_package(simdjson CONFIG REQUIRED)
find_package(unofficial-lmdb CONFIG REQUIRED)
find_package(spdlog CONFIG REQUIRED)
find_package(nlohmann_json CONFIG REQUIRED)

# GCS SDK (optional)
if(USE_GCS)
    find_package(google_cloud_cpp_storage CONFIG REQUIRED)
endif()

# USearch configuration - disable its internal fetching of nlohmann_json
option(USEARCH_USE_FP16LIB "Use FP16" OFF)
option(USEARCH_USE_SIMSIMD "Use SimSIMD" OFF)
set(USEARCH_USE_FP16LIB OFF CACHE BOOL "" FORCE)
set(USEARCH_USE_SIMSIMD OFF CACHE BOOL "" FORCE)
set(USEARCH_USE_OPENMP OFF CACHE BOOL "" FORCE)
set(USEARCH_BUILD_LIB OFF CACHE BOOL "" FORCE)
set(USEARCH_BUILD_TEST OFF CACHE BOOL "" FORCE)

# Tell FetchContent that nlohmann_json is already available
set(FETCHCONTENT_TRY_FIND_PACKAGE_MODE ALWAYS)

# USearch is header-only, fetch it
include(FetchContent)
FetchContent_Declare(
    usearch
    GIT_REPOSITORY https://github.com/unum-cloud/usearch.git
    GIT_TAG v2.12.0
)
FetchContent_MakeAvailable(usearch)

# Proto generation
set(PROTO_FILES ${CMAKE_SOURCE_DIR}/protos/gnoril.proto)
set(PROTO_OUT_DIR ${CMAKE_BINARY_DIR}/generated)
file(MAKE_DIRECTORY ${PROTO_OUT_DIR})

# Find protoc and grpc_cpp_plugin
find_program(PROTOC_EXECUTABLE protoc REQUIRED)
find_program(GRPC_CPP_PLUGIN grpc_cpp_plugin REQUIRED)

# Generate proto sources
add_custom_command(
    OUTPUT
        ${PROTO_OUT_DIR}/gnoril.pb.cc
        ${PROTO_OUT_DIR}/gnoril.pb.h
        ${PROTO_OUT_DIR}/gnoril.grpc.pb.cc
        ${PROTO_OUT_DIR}/gnoril.grpc.pb.h
    COMMAND ${PROTOC_EXECUTABLE}
        --proto_path=${CMAKE_SOURCE_DIR}/protos
        --cpp_out=${PROTO_OUT_DIR}
        --grpc_out=${PROTO_OUT_DIR}
        --plugin=protoc-gen-grpc=${GRPC_CPP_PLUGIN}
        ${PROTO_FILES}
    DEPENDS ${PROTO_FILES}
    COMMENT "Generating gRPC sources from proto"
)

add_library(proto_lib STATIC
    ${PROTO_OUT_DIR}/gnoril.pb.cc
    ${PROTO_OUT_DIR}/gnoril.grpc.pb.cc
)
target_include_directories(proto_lib PUBLIC ${PROTO_OUT_DIR})
target_link_libraries(proto_lib PUBLIC
    protobuf::libprotobuf
    gRPC::grpc++
)

# Main executable - SEARCH SERVICE ONLY
add_executable(retrieval_layer
    src/main.cpp
    src/search_service.cpp
    src/graph_loader.cpp
    src/npy_loader.cpp
    src/vector_index.cpp
    src/metadata_store.cpp
    src/gcs_storage.cpp
)

target_include_directories(retrieval_layer PRIVATE
    ${CMAKE_SOURCE_DIR}/include
    ${PROTO_OUT_DIR}
)

# Add USE_GCS compile definition if enabled
if(USE_GCS)
    target_compile_definitions(retrieval_layer PRIVATE USE_GCS)
endif()

target_link_libraries(retrieval_layer PRIVATE
    proto_lib
    Threads::Threads
    simdjson::simdjson
    unofficial::lmdb::lmdb
    spdlog::spdlog
    usearch
    nlohmann_json::nlohmann_json
)

# Link GCS SDK if enabled
if(USE_GCS)
    target_link_libraries(retrieval_layer PRIVATE google-cloud-cpp::storage)
endif()
