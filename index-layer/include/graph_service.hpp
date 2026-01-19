#pragma once

#include <grpcpp/grpcpp.h>
#include "gnoril.grpc.pb.h"
#include "vector_index.hpp"

namespace vector_layer {

// Write-only service for indexing graphs during book processing
class GraphIndexingServiceImpl final : public gnoril::datalayer::v1::GraphIndexingService::Service {
public:
    GraphIndexingServiceImpl(const std::string& lmdb_base_path, VectorIndex& vectors);

    grpc::Status IndexGraph(
        grpc::ServerContext* context,
        const gnoril::datalayer::v1::IndexGraphRequest* request,
        gnoril::datalayer::v1::IndexGraphResponse* response) override;

private:
    std::string lmdb_base_path_;
    VectorIndex& vectors_;
};

} // namespace vector_layer
