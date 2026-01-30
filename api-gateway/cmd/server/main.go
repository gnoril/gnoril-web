package main

import (
	"context"
	"log/slog"
	"net/http"
	"os"

	"github.com/go-chi/chi/v5"
	"github.com/zitadel/zitadel-go/v3/pkg/zitadel"

	"gnoril/api-gateway/auth"
	"gnoril/api-gateway/chat"
	"gnoril/api-gateway/file"
	"gnoril/api-gateway/settings"

	"gnoril/api-gateway/internal/handler"
	"gnoril/api-gateway/internal/middleware"
	"gnoril/api-gateway/internal/storage"
	"gnoril/api-gateway/orchestration"
	"gnoril/api-gateway/settings"
	"gnoril/api-gateway/ws"

	"gnoril/api-gateway/internal/auth/session_auth"
	"gnoril/api-gateway/internal/handler"
	"gnoril/api-gateway/internal/middleware"
	"gnoril/api-gateway/internal/storage"
	"gnoril/api-gateway/orchestration"
	"gnoril/api-gateway/settings"
	"gnoril/api-gateway/ws"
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

	// Initialize Auth Middleware
	log.Println("Initializing Auth Middleware...")
	authMiddleware, err := auth.NewMiddleware()
	if err != nil {
		log.Fatalf("Critical: Failed to initialize auth middleware: %v", err)
	}
	log.Println("Auth Middleware initialized successfully")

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

	authHandler := handler.NewAuthHandler()
	sessionAuthHandler := handler.NewDirectAuthHandler()

	fileHandler := handler.NewFileHandler(storageProvider)

	// Unified WS Handler
	unifiedWSHandler := handler.NewUnifiedWSHandler(wsHub, dlClient)

	// Setup Router
	r := chi.NewRouter()

	// Basic Middleware
	r.Use(middleware.Logger)
	r.Use(middleware.Recoverer)

	corsConfig := cors.Options{
		AllowedOrigins:   allowedOrigins,
		AllowedMethods:   []string{"GET", "POST", "PUT", "DELETE", "OPTIONS", "PATCH"},
		AllowedHeaders:   []string{"Accept", "Authorization", "Content-Type", "X-CSRF-Token", "Set-Cookie"},
		ExposedHeaders:   []string{"Link"},
		AllowCredentials: true,
		MaxAge:           300,
	}

	r.Use(cors.Handler(corsConfig))

	slog.Info("Initializing auth system selection")
	// Feature flag to choose authentication method
	// USE_DIRECT_AUTH=true: Use Zitadel Session API (new direct auth)
	// USE_DIRECT_AUTH=false or not set: Use OAuth redirect flow (legacy)
	// Default: useDirectAuth = true (new system enabled by default)
	useDirectAuth := os.Getenv("USE_DIRECT_AUTH") == "true"

	slog.Info("USE_DIRECT_AUTH environment variable: %v", useDirectAuth)

	// Feature flag to choose authentication method
	// USE_DIRECT_AUTH=true: Use Zitadel Session API (new direct auth)
	// USE_DIRECT_AUTH=false or not set: Use OAuth redirect flow (legacy)
	// Default: useDirectAuth = true (new system enabled by default)
	useDirectAuth := os.Getenv("USE_DIRECT_AUTH") == "true"

	slog.Info("USE_DIRECT_AUTH environment variable: %v", useDirectAuth)

	// For both auth methods, we need to register both route sets
	// Direct auth routes
	sessionAuthMW := session_auth.NewSessionMiddleware()
	sessionMW := session_auth.NewSessionMiddleware()
	r.Use(sessionAuthMW.ValidateSession)

	// OAuth auth routes
	oauthMW := auth.NewMiddleware()

	// Apply appropriate auth middleware based on feature flag
	if useDirectAuth {
		authMiddlewareToUse = &sessionMW.Middleware
		slog.Info("Using Direct Auth ( Zitadel Session API)")
	} else {
		authMiddlewareToUse = oauthMW
		slog.Info("Using OAuth redirect flow (legacy)")
	}

	r.Use(cors.Handler(corsConfig))

	authServerURL := os.Getenv("ZITADEL_EXTERNAL_ISSUER")
	if authServerURL == "" {
		authServerURL = "http://localhost:8084"
	}

	allowedOrigins := []string{frontendURL, authServerURL, "http://localhost:5173", "http://localhost:8085"}

	// Public Routes
	r.Get("/health", func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusOK)
		w.Write([]byte("OK"))
	})

	// Auth Routes - uses auth method based on feature flag
	r.Route("/auth", func(r chi.Router) {
		if useDirectAuth {
			sessionAuthHandler.RegisterRoutes(r)
		} else {
			authHandler.RegisterRoutes(r)
		}
	})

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
