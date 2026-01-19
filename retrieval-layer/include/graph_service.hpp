#pragma once

#include <grpcpp/grpcpp.h>
#include "gnoril.grpc.pb.h"
#include "metadata_store.hpp"
#include "vector_index.hpp"

namespace vector_layer {

class GraphIngestionServiceImpl final : public gnoril::datalayer::v1::GraphIngestionService::Service {
public:
    GraphIngestionServiceImpl(MetadataStore& metadata, VectorIndex& vectors);

    grpc::Status IndexGraph(
        grpc::ServerContext* context,
        const gnoril::datalayer::v1::IndexGraphRequest* request,
        gnoril::datalayer::v1::IndexGraphResponse* response) override;

    grpc::Status SearchGraph(
        grpc::ServerContext* context,
        const gnoril::datalayer::v1::SearchGraphRequest* request,
        gnoril::datalayer::v1::SearchGraphResponse* response) override;

private:
    MetadataStore& metadata_;
    VectorIndex& vectors_;
};

} // namespace vector_layer
