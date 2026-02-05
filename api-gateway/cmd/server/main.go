package main

import (
	"context"
	"log"
	"log/slog"
	"net/http"
	"os"
	"path/filepath"
	"strings"

	"github.com/go-chi/chi/v5"
	"github.com/go-chi/chi/v5/middleware"
	"github.com/go-chi/cors"

	"gnoril/api-gateway/handlers"
	"gnoril/api-gateway/internal/auth"
	"gnoril/api-gateway/internal/client"
	"gnoril/api-gateway/internal/handler"
	"gnoril/api-gateway/internal/job"
	"gnoril/api-gateway/internal/storage"
	"gnoril/api-gateway/internal/ws"
)

func main() {
	log.Println("Starting API Gateway initialization...")

	// Initialize Data Layer Client
	log.Println("Initializing Data Layer Client...")
	dlClient, err := client.NewDataLayerClient()
	if err != nil {
		log.Fatalf("Critical: Failed to connect to data layer: %v", err)
	}
	defer dlClient.Close()
	log.Println("Data Layer Client initialized successfully")

	// Initialize Auth Handler
	log.Println("Initializing Auth Handler...")
	authHandler, err := handlers.NewAuthHandler()
	if err != nil {
		log.Fatalf("Critical: Failed to initialize auth handler: %v", err)
	}
	log.Println("Auth Handler initialized successfully")

	// Initialize Orchestration Layer Client
	log.Println("Initializing Orchestration Layer Client...")
	orchestrationClient, err := client.NewOrchestrationLayerClient()
	if err != nil {
		log.Printf("Warning: Failed to connect to orchestration layer: %v (chat streaming will not work)", err)
	} else {
		defer orchestrationClient.Close()
		log.Println("Orchestration Layer Client initialized successfully")
	}

	// Initialize Job Scheduler
	var jobScheduler job.Scheduler
	if os.Getenv("APP_ENV") == "production" {
		log.Println("Initializing Cloud Task Scheduler...")
		cloudTaskScheduler, err := job.NewCloudTaskScheduler()
		if err != nil {
			log.Fatalf("Critical: Failed to initialize Cloud Task Scheduler: %v", err)
		}
		jobScheduler = cloudTaskScheduler
		log.Println("Cloud Task Scheduler initialized successfully")
	} else {
		log.Println("Initializing HTTP Ingestion Layer Scheduler (development mode)...")
		bookProcessorURL := os.Getenv("INGESTION_LAYER_URL")
		if bookProcessorURL == "" {
			bookProcessorURL = "http://ingestion-layer:8080"
		}
		jobScheduler = job.NewHTTPJobScheduler(bookProcessorURL)
		log.Println("HTTP Ingestion Layer Scheduler initialized successfully")
	}

	// Initialize Storage (moved before handlers since BookHandler needs it)
	var storageProvider storage.Provider
	if os.Getenv("APP_ENV") == "production" {
		log.Println("Initializing GCS Storage...")
		bucketName := os.Getenv("GCS_BUCKET_NAME")
		if bucketName == "" {
			log.Fatalf("GCS_BUCKET_NAME is required in production")
		}
		gcs, err := storage.NewGCSStorage(context.Background(), bucketName)
		if err != nil {
			log.Fatalf("Failed to initialize GCS storage: %v", err)
		}
		storageProvider = gcs
	} else {
		log.Println("Initializing Local Storage...")
		storageProvider = storage.NewLocalStorage("./uploads", "/uploads")
	}

	// Initialize Handlers
	userHandler := handler.NewUserHandler(dlClient)
	// Initialize WebSocket Hub and Handler before NoteHandler
	wsHub := ws.NewHub()
	// NoteHandler gets Hub injected
	noteHandler := handler.NewNoteHandler(dlClient, wsHub)
	// Job Progress Tracker for real-time progress updates
	progressTracker := handler.NewJobProgressTracker(wsHub, dlClient)
	bookHandler := handler.NewBookHandler(dlClient, jobScheduler, storageProvider, progressTracker)
	annotationHandler := handler.NewAnnotationHandler(dlClient)
	chatHandler := handler.NewChatHandler(dlClient, orchestrationClient)
	settingsHandler := handler.NewSettingsHandler(dlClient)

	fileHandler := handler.NewFileHandler(storageProvider)

	// Unified WS Handler
	unifiedWSHandler := handler.NewUnifiedWSHandler(wsHub, dlClient)

	// Setup Router
	r := chi.NewRouter()

	// Basic Middleware
	r.Use(middleware.Logger)
	r.Use(middleware.Recoverer)

	// CORS Configuration
	frontendURL := os.Getenv("FRONTEND_URL")
	if frontendURL == "" {
		frontendURL = "http://localhost:5173"
	}

	corsConfig := cors.Options{
		AllowedOrigins:   []string{frontendURL, "http://localhost:8085", "http://localhost:8091"},
		AllowedMethods:   []string{"GET", "POST", "PUT", "DELETE", "OPTIONS", "PATCH"},
		AllowedHeaders:   []string{"Accept", "Authorization", "Content-Type", "X-CSRF-Token", "Set-Cookie"},
		ExposedHeaders:   []string{"Link"},
		AllowCredentials: true,
		MaxAge:           300,
	}

	r.Use(cors.Handler(corsConfig))

	slog.Info("Initializing auth system")

	// Initialize auth middleware
	authMiddleware, err := auth.NewKratosMiddleware()
	if err != nil {
		log.Fatalf("Critical: Failed to initialize auth middleware: %v", err)
	}

	// Public Routes
	r.Get("/health", func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusOK)
		w.Write([]byte("OK"))
	})

	// Auth Routes
	authHandler.RegisterRoutes(r)

	// Authenticated Routes
	r.Group(func(r chi.Router) {
		r.Use(authMiddleware.Authenticate)

		// User Routes
		r.Route("/users", func(r chi.Router) {
			userHandler.RegisterRoutes(r)
		})

		// Book Routes
		r.Route("/books", func(r chi.Router) {
			bookHandler.RegisterRoutes(r)
		})

		// Annotation Routes
		r.Route("/annotations", func(r chi.Router) {
			annotationHandler.RegisterRoutes(r)
		})

		// Note Routes
		r.Route("/notes", func(r chi.Router) {
			noteHandler.RegisterRoutes(r)
		})

		// WebSocket Routes for real-time sync
		r.Get("/ws/sync", unifiedWSHandler.HandleConnection)

		// Chat Routes
		r.Route("/chat", func(r chi.Router) {
			chatHandler.RegisterRoutes(r)
		})

		// Settings Routes
		r.Route("/settings", func(r chi.Router) {
			settingsHandler.RegisterRoutes(r)
		})

		// File Upload Routes
		r.Route("/upload", func(r chi.Router) {
			fileHandler.RegisterRoutes(r)
		})
	})

	// Serve Static Files (Uploads)
	// Ensure directory exists
	os.MkdirAll("./uploads", 0755)
	workDir, _ := os.Getwd()
	uploadDir := http.Dir(filepath.Join(workDir, "uploads"))
	r.Get("/uploads/*", func(w http.ResponseWriter, r *http.Request) {
		rctx := chi.RouteContext(r.Context())
		pathPrefix := strings.TrimSuffix(rctx.RoutePattern(), "/*")
		fs := http.StripPrefix(pathPrefix, http.FileServer(uploadDir))
		fs.ServeHTTP(w, r)
	})

	port := os.Getenv("PORT")
	if port == "" {
		port = "8085"
	}

	log.Printf("Starting API Gateway on port %s", port)
	if err := http.ListenAndServe(":"+port, r); err != nil {
		log.Fatalf("Failed to start server: %v", err)
	}
}
