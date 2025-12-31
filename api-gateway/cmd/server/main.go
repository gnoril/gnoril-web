package main

import (
	"log"
	"net/http"
	"os"

	"github.com/go-chi/chi/v5"
	"github.com/go-chi/chi/v5/middleware"
	"github.com/go-chi/cors"

	"gnoril/api-gateway/internal/auth"
	"gnoril/api-gateway/internal/client"
	"gnoril/api-gateway/internal/handler"
)

func main() {
	// Initialize Data Layer Client
	dlClient, err := client.NewDataLayerClient()
	if err != nil {
		log.Fatalf("Failed to connect to data layer: %v", err)
	}
	defer dlClient.Close()

	// Initialize Auth Middleware
	authMiddleware, err := auth.NewMiddleware()
	if err != nil {
		log.Fatalf("Failed to initialize auth middleware: %v", err)
	}

	// Initialize Handlers
	userHandler := handler.NewUserHandler(dlClient)
	bookHandler := handler.NewBookHandler(dlClient)
	annotationHandler := handler.NewAnnotationHandler(dlClient)
	noteHandler := handler.NewNoteHandler(dlClient)
	chatHandler := handler.NewChatHandler(dlClient)
	settingsHandler := handler.NewSettingsHandler(dlClient)

	// Setup Router
	r := chi.NewRouter()

	// Basic Middleware
	r.Use(middleware.Logger)
	r.Use(middleware.Recoverer)
	r.Use(cors.Handler(cors.Options{
		AllowedOrigins:   []string{"*"}, // Configure appropriately for production
		AllowedMethods:   []string{"GET", "POST", "PUT", "DELETE", "OPTIONS", "PATCH"},
		AllowedHeaders:   []string{"Accept", "Authorization", "Content-Type", "X-CSRF-Token"},
		ExposedHeaders:   []string{"Link"},
		AllowCredentials: true,
		MaxAge:           300,
	}))

	// Public Routes
	r.Get("/health", func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusOK)
		w.Write([]byte("OK"))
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

		// Chat Routes
		r.Route("/chat", func(r chi.Router) {
			chatHandler.RegisterRoutes(r)
		})

		// Settings Routes
		r.Route("/settings", func(r chi.Router) {
			settingsHandler.RegisterRoutes(r)
		})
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
