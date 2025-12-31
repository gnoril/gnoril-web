package main

import (
	"fmt"
	"log"
	"net"
	"os"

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
	)

	// Setup gRPC server
	port := os.Getenv("PORT")
	if port == "" {
		port = "50051"
	}

	lis, err := net.Listen("tcp", fmt.Sprintf(":%s", port))
	if err != nil {
		log.Fatalf("Failed to listen: %v", err)
	}

	s := grpc.NewServer()

	// Register the service
	pb.RegisterDataLayerServiceServer(s, dataLayerHandler)

	// Enable reflection for grpc-ui
	reflection.Register(s)

	log.Printf("Starting data-layer server on port %s", port)
	if err := s.Serve(lis); err != nil {
		log.Fatalf("Failed to serve: %v", err)
	}
}
