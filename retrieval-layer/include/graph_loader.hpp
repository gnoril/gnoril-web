#pragma once

#include <string>
#include <vector>
#include <optional>

namespace vector_layer {

/**
 * GraphNode - Parsed node from graph JSON
 */
struct GraphNode {
    std::string id;           // e.g., "sent_0", "topic_1"
    std::string type;         // "Vs" or "Vt"
    std::string text;
    int sentence_idx = -1;    // For Vs nodes, links to embedding
    std::string metadata_json; // Full metadata for LMDB storage
};

/**
 * GraphEdge - Parsed edge from graph JSON
 */
struct GraphEdge {
    std::string source_id;
    std::string target_id;
    std::string relation;     // "contains", "Sequence", etc.
    float confidence = 1.0f;
};

/**
 * GraphData - Complete parsed graph
 */
struct GraphData {
    std::vector<GraphNode> nodes;
    std::vector<GraphEdge> edges;
    int num_sentences = 0;
    int num_chapters = 0;
    bool has_embeddings = false;
};

/**
 * Load graph from JSON file using simdjson
 */
std::optional<GraphData> load_graph(const std::string& path);

} // namespace vector_layer
