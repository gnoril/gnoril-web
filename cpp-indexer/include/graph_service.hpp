#pragma once

#include <grpcpp/grpcpp.h>
#include "gnoril.grpc.pb.h"
#include "metadata_store.hpp"
#include "vector_index.hpp"

namespace indexer {

// Write-only service for indexing graphs during book processing
class GraphIndexingServiceImpl final : public gnoril::datalayer::v1::GraphIndexingService::Service {
public:
    GraphIndexingServiceImpl(MetadataStore& metadata, VectorIndex& vectors);

    grpc::Status IndexGraph(
        grpc::ServerContext* context,
        const gnoril::datalayer::v1::IndexGraphRequest* request,
        gnoril::datalayer::v1::IndexGraphResponse* response) override;

private:
    MetadataStore& metadata_;
    VectorIndex& vectors_;
};

} // namespace indexer
