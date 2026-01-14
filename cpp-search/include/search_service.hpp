#pragma once

#include <grpcpp/grpcpp.h>
#include "gnoril.grpc.pb.h"
#include "metadata_store.hpp"
#include "vector_index.hpp"

namespace search {

class GraphSearchServiceImpl final : public gnoril::datalayer::v1::GraphSearchService::Service {
public:
    GraphSearchServiceImpl(MetadataStore& metadata, VectorIndex& vectors);

    grpc::Status SearchGraph(
        grpc::ServerContext* context,
        const gnoril::datalayer::v1::SearchGraphRequest* request,
        gnoril::datalayer::v1::SearchGraphResponse* response) override;

private:
    MetadataStore& metadata_;
    VectorIndex& vectors_;
    
    // GCS client for lazy loading indexes
    bool ensureBookLoaded(const std::string& book_id);
    std::set<std::string> loaded_books_;
};

} // namespace search
