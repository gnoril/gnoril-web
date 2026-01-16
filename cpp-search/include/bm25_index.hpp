#pragma once

#include <string>
#include <vector>
#include <unordered_map>
#include <unordered_set>
#include <cmath>
#include <algorithm>
#include <sstream>
#include <cctype>

namespace search {

/**
 * Simple BM25 implementation for hybrid search.
 * Stores inverted index in memory per book.
 */
class BM25Index {
public:
    explicit BM25Index(float k1 = 1.2f, float b = 0.75f)
        : k1_(k1), b_(b), avg_doc_len_(0.0f), total_docs_(0) {}

    // Add a document to the index
    void add_document(int doc_id, const std::string& text) {
        auto tokens = tokenize(text);
        doc_lengths_[doc_id] = static_cast<int>(tokens.size());
        total_docs_++;
        
        // Update average doc length
        int total_len = 0;
        for (const auto& [id, len] : doc_lengths_) {
            total_len += len;
        }
        avg_doc_len_ = static_cast<float>(total_len) / total_docs_;
        
        // Build inverted index
        std::unordered_set<std::string> seen;
        for (const auto& token : tokens) {
            // Term frequency in this doc
            term_freqs_[doc_id][token]++;
            
            // Document frequency (count unique docs containing term)
            if (seen.find(token) == seen.end()) {
                doc_freqs_[token]++;
                seen.insert(token);
            }
        }
    }

    // Search and return scored results
    std::vector<std::pair<int, float>> search(const std::string& query, int top_k) {
        auto query_tokens = tokenize(query);
        std::unordered_map<int, float> scores;
        
        for (const auto& token : query_tokens) {
            auto df_it = doc_freqs_.find(token);
            if (df_it == doc_freqs_.end()) continue;
            
            int df = df_it->second;
            float idf = std::log((total_docs_ - df + 0.5f) / (df + 0.5f) + 1.0f);
            
            // Score each document containing this term
            for (const auto& [doc_id, term_map] : term_freqs_) {
                auto tf_it = term_map.find(token);
                if (tf_it == term_map.end()) continue;
                
                int tf = tf_it->second;
                int doc_len = doc_lengths_[doc_id];
                
                // BM25 formula
                float numerator = tf * (k1_ + 1.0f);
                float denominator = tf + k1_ * (1.0f - b_ + b_ * (doc_len / avg_doc_len_));
                float score = idf * (numerator / denominator);
                
                scores[doc_id] += score;
            }
        }
        
        // Convert to sorted vector
        std::vector<std::pair<int, float>> results(scores.begin(), scores.end());
        std::sort(results.begin(), results.end(), 
            [](const auto& a, const auto& b) { return a.second > b.second; });
        
        if (results.size() > static_cast<size_t>(top_k)) {
            results.resize(top_k);
        }
        
        return results;
    }

    bool empty() const { return total_docs_ == 0; }
    int size() const { return total_docs_; }

private:
    std::vector<std::string> tokenize(const std::string& text) {
        std::vector<std::string> tokens;
        std::string current;
        
        for (char c : text) {
            if (std::isalnum(c)) {
                current += std::tolower(c);
            } else if (!current.empty()) {
                if (current.length() > 2) {  // Skip very short tokens
                    tokens.push_back(current);
                }
                current.clear();
            }
        }
        if (!current.empty() && current.length() > 2) {
            tokens.push_back(current);
        }
        
        return tokens;
    }

    float k1_, b_;
    float avg_doc_len_;
    int total_docs_;
    
    std::unordered_map<int, int> doc_lengths_;  // doc_id -> length
    std::unordered_map<std::string, int> doc_freqs_;  // term -> doc count
    std::unordered_map<int, std::unordered_map<std::string, int>> term_freqs_;  // doc_id -> term -> freq
};

/**
 * Reciprocal Rank Fusion (RRF) for combining multiple ranked lists.
 * RRF(d) = sum(1 / (k + rank(d))) across all lists
 */
class RRFFusion {
public:
    explicit RRFFusion(int k = 60) : k_(k) {}

    // Fuse two ranked lists: vector results and BM25 results
    std::vector<std::pair<int, float>> fuse(
        const std::vector<std::pair<int, float>>& vector_results,
        const std::vector<std::pair<int, float>>& bm25_results,
        int top_k) {
        
        std::unordered_map<int, float> rrf_scores;
        
        // Add vector results with RRF score
        for (size_t rank = 0; rank < vector_results.size(); ++rank) {
            int doc_id = vector_results[rank].first;
            rrf_scores[doc_id] += 1.0f / (k_ + rank + 1);
        }
        
        // Add BM25 results with RRF score
        for (size_t rank = 0; rank < bm25_results.size(); ++rank) {
            int doc_id = bm25_results[rank].first;
            rrf_scores[doc_id] += 1.0f / (k_ + rank + 1);
        }
        
        // Convert to sorted vector
        std::vector<std::pair<int, float>> fused(rrf_scores.begin(), rrf_scores.end());
        std::sort(fused.begin(), fused.end(),
            [](const auto& a, const auto& b) { return a.second > b.second; });
        
        if (fused.size() > static_cast<size_t>(top_k)) {
            fused.resize(top_k);
        }
        
        return fused;
    }

private:
    int k_;  // RRF constant (typically 60)
};

} // namespace search
