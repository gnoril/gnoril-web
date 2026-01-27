#pragma once

#include <grpcpp/grpcpp.h>
#include "gnoril.grpc.pb.h"
#include "vector_index.hpp"
#include "bm25_index.hpp"
#include <map>
#include <set>

namespace search {

class GraphSearchServiceImpl final : public gnoril::datalayer::v1::GraphSearchService::Service {
public:
    GraphSearchServiceImpl(const std::string& lmdb_base_path, vector_layer::VectorIndex& vectors);

    grpc::Status SearchGraph(
        grpc::ServerContext* context,
        const gnoril::datalayer::v1::SearchGraphRequest* request,
        gnoril::datalayer::v1::SearchGraphResponse* response) override;

    grpc::Status GetBookTOC(
        grpc::ServerContext* context,
        const gnoril::datalayer::v1::GetBookTOCRequest* request,
        gnoril::datalayer::v1::GetBookTOCResponse* response) override;

    grpc::Status GetChapterSummaries(
        grpc::ServerContext* context,
        const gnoril::datalayer::v1::GetChapterSummariesRequest* request,
        gnoril::datalayer::v1::GetChapterSummariesResponse* response) override;

private:
    std::string lmdb_base_path_;
    vector_layer::VectorIndex& vectors_;
    
    // BM25 indices per book for hybrid search
    std::map<std::string, BM25Index> bm25_indices_;
    
    bool ensureBookLoaded(const std::string& book_id, const std::string& user_id);
    std::set<std::string> loaded_books_;
};

} // namespace search
