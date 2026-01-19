#include "graph_loader.hpp"
#include <simdjson.h>
#include <spdlog/spdlog.h>
#include <fstream>

namespace vector_layer {

std::optional<GraphData> load_graph(const std::string& path) {
    simdjson::ondemand::parser parser;
    simdjson::padded_string json;
    
    auto error = simdjson::padded_string::load(path).get(json);
    if (error) {
        spdlog::error("Failed to load JSON file: {}", path);
        return std::nullopt;
    }

    GraphData data;

    try {
        simdjson::ondemand::document doc = parser.iterate(json);
        
        // Parse nodes array
        auto nodes = doc["nodes"].get_array();
        for (auto node_val : nodes) {
            auto node_obj = node_val.get_object();
            
            GraphNode node;
            std::string metadata = "{";
            bool first_meta = true;
            
            for (auto field : node_obj) {
                std::string_view key;
                if (field.unescaped_key().get(key)) { continue; }
                
                if (key == "id") {
                    node.id = std::string(field.value().get_string().value());
                } else if (key == "type") {
                    node.type = std::string(field.value().get_string().value());
                } else if (key == "text") {
                    node.text = std::string(field.value().get_string().value());
                } else if (key == "sentence_idx") {
                    node.sentence_idx = static_cast<int>(field.value().get_int64().value());
                } else if (key == "bbox" || key == "cfi" || key == "page" || 
                           key == "chapter_name" || key == "hierarchy_level" || 
                           key == "summary" || key == "key_characters" || key == "key_events") {
                    
                    if (!first_meta) metadata += ",";
                    first_meta = false;
                    
                    metadata += "\"";
                    metadata += key;
                    metadata += "\":";
                    
                    std::string_view raw_token;
                    if (!field.value().raw_json_token().get(raw_token)) {
                        metadata += std::string(raw_token);
                    }
                }
            }
            
            metadata += "}";
            node.metadata_json = metadata;
            
            if (node.type == "Vs") {
                data.num_sentences++;
            } else if (node.type == "Vt") {
                data.num_chapters++;
            }
            
            data.nodes.push_back(std::move(node));
        }

        // Parse edges
        auto edges_arr = doc["edges"].get_array();
        for (auto edge_val : edges_arr) {
            auto edge_obj = edge_val.get_object();
            
            GraphEdge edge;
            edge.source_id = std::string(edge_obj["source"].get_string().value());
            edge.target_id = std::string(edge_obj["target"].get_string().value());
            
            if (auto rel = edge_obj["relation_type"]; !rel.error()) {
                edge.relation = std::string(rel.get_string().value());
            }
            
            if (auto conf = edge_obj["confidence"]; !conf.error()) {
                edge.confidence = static_cast<float>(conf.get_double().value());
            }
            
            data.edges.push_back(std::move(edge));
        }

        // Parse metadata
        if (auto meta = doc["metadata"]; !meta.error()) {
            auto meta_obj = meta.get_object();
            if (auto has_emb = meta_obj["has_embeddings"]; !has_emb.error()) {
                data.has_embeddings = has_emb.get_bool().value();
            }
        }

        spdlog::info("Loaded graph: {} nodes ({} Vs, {} Vt), {} edges",
                     data.nodes.size(), data.num_sentences, data.num_chapters,
                     data.edges.size());

        return data;

    } catch (const simdjson::simdjson_error& e) {
        spdlog::error("JSON parse error: {}", e.what());
        return std::nullopt;
    }
}

} // namespace vector_layer
