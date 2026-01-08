package main

import (
	"log"
	"net/http"
	"os"
	"strings"

	"golang.org/x/net/http2"
	"golang.org/x/net/http2/h2c"
	"google.golang.org/grpc"
	"google.golang.org/grpc/reflection"

	"gnoril/data-layer/internal/config"
	"gnoril/data-layer/internal/handler"
	"gnoril/data-layer/internal/model"
	"gnoril/data-layer/internal/repository"
	pb "gnoril/data-layer/pkg/api/v1"
)

func main() {
	// Load database configuration
	dbConfig := config.LoadConfigFromEnv()

	// Connect to database
	db, err := config.ConnectDatabase(dbConfig)
	if err != nil {
		log.Fatalf("Failed to connect to database: %v", err)
	}

	// Get underlying sql.DB for cleanup
	sqlDB, err := db.DB()
	if err != nil {
		log.Fatalf("Failed to get sql.DB: %v", err)
	}
	defer sqlDB.Close()

	// Run auto-migrations
	log.Println("Running database migrations...")
	err = db.AutoMigrate(
		&model.User{},
		&model.Book{},
		&model.ReadingProgress{},
		&model.Annotation{},
		&model.Note{},
		&model.ChatSession{},
		&model.ChatMessage{},
		&model.TagUsage{},
		&model.UserSettings{},
		&model.ProcessingJob{},
	)
	if err != nil {
		log.Fatalf("Failed to run migrations: %v", err)
	}
	log.Println("Database migrations completed")

	// Seed test data only in local development
	if os.Getenv("SEED_DATA") == "true" {
		config.SeedTestData(db)
	}

	// Initialize repositories
	userRepo := repository.NewPostgresUserRepository(db)
	bookRepo := repository.NewPostgresBookRepository(db)
	progressRepo := repository.NewPostgresReadingProgressRepository(db)
	annotationRepo := repository.NewPostgresAnnotationRepository(db)
	noteRepo := repository.NewPostgresNoteRepository(db)
	chatSessionRepo := repository.NewPostgresChatSessionRepository(db)
	chatMessageRepo := repository.NewPostgresChatMessageRepository(db)
	tagUsageRepo := repository.NewPostgresTagUsageRepository(db)
	userSettingsRepo := repository.NewPostgresUserSettingsRepository(db)
	jobRepo := repository.NewPostgresJobRepository(db)

	// Create handler with all repositories
	dataLayerHandler := handler.NewDataLayerHandler(
		userRepo,
		bookRepo,
		progressRepo,
		annotationRepo,
		noteRepo,
		chatSessionRepo,
		chatMessageRepo,
		tagUsageRepo,
		userSettingsRepo,
		jobRepo,
	)

	// Setup gRPC server
	grpcServer := grpc.NewServer()

	// Register the service
	pb.RegisterDataLayerServiceServer(grpcServer, dataLayerHandler)

	// Enable reflection for grpc-ui
	reflection.Register(grpcServer)

	// Get port from environment (Cloud Run sets PORT)
	port := os.Getenv("PORT")
	if port == "" {
		port = "8080"
	}

	// Create HTTP handler that routes gRPC requests to grpcServer
	// This is required for Cloud Run h2c (HTTP/2 cleartext) support
	httpHandler := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		// Check if this is a gRPC request (Content-Type starts with application/grpc)
		if r.ProtoMajor == 2 && strings.HasPrefix(r.Header.Get("Content-Type"), "application/grpc") {
			grpcServer.ServeHTTP(w, r)
			return
		}
		// For non-gRPC requests, return a simple health check
		w.WriteHeader(http.StatusOK)
		w.Write([]byte("data-layer service is running"))
	})

	// Wrap with h2c handler for HTTP/2 cleartext support (required by Cloud Run)
	h2cHandler := h2c.NewHandler(httpHandler, &http2.Server{})

	// Create HTTP server
	httpServer := &http.Server{
		Addr:    ":" + port,
		Handler: h2cHandler,
	}

	log.Printf("Starting data-layer server with h2c support on port %s", port)
	if err := httpServer.ListenAndServe(); err != nil {
		log.Fatalf("Failed to serve: %v", err)
	}
}
