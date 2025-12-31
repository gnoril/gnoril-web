module gnoril/api-gateway

go 1.23.7

require (
	github.com/go-chi/chi/v5 v5.2.2
	github.com/go-chi/cors v1.2.1
	gnoril/data-layer v0.0.0
	google.golang.org/grpc v1.74.2
)

replace gnoril/data-layer => ../data-layer

require (
	github.com/zitadel/zitadel-go/v3 v3.19.0 // indirect
	golang.org/x/net v0.40.0 // indirect
	golang.org/x/sys v0.33.0 // indirect
	golang.org/x/text v0.27.0 // indirect
	google.golang.org/genproto/googleapis/rpc v0.0.0-20250603155806-513f23925822 // indirect
	google.golang.org/protobuf v1.36.11 // indirect
)
