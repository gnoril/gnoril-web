package config

import (
	"log"

	"github.com/google/uuid"
	"gorm.io/gorm"

	"gnoril/data-layer/internal/model"
)

// SeedTestData seeds test data for local development
// Only runs when SEED_DATA environment variable is set to "true"
func SeedTestData(db *gorm.DB) {
	log.Println("Seeding test data for local development...")

	// Test User
	testUserID := uuid.MustParse("11111111-1111-1111-1111-111111111111")
	testUser := &model.User{
		ID:                testUserID,
		Email:             "test@example.com",
		HomeShard:         "local",
		PreferredLanguage: "en",
		Tier:              "pro",
	}

	// Only create if doesn't exist
	var existing model.User
	result := db.First(&existing, "id = ?", testUserID)
	if result.Error == gorm.ErrRecordNotFound {
		if err := db.Create(testUser).Error; err != nil {
			log.Printf("Failed to seed test user: %v", err)
		} else {
			log.Printf("Created test user: %s", testUser.Email)
		}
	} else {
		log.Println("Test user already exists, skipping...")
	}

	// Test Book
	testBookID := uuid.MustParse("22222222-2222-2222-2222-222222222222")
	testBook := &model.Book{
		ID:       testBookID,
		UserID:   testUserID,
		Title:    "Sample Book",
		Author:   "Test Author",
		FileURL:  "https://example.com/sample.epub",
		FileType: "epub",
	}

	var existingBook model.Book
	result = db.First(&existingBook, "id = ?", testBookID)
	if result.Error == gorm.ErrRecordNotFound {
		if err := db.Create(testBook).Error; err != nil {
			log.Printf("Failed to seed test book: %v", err)
		} else {
			log.Printf("Created test book: %s", testBook.Title)
		}
	} else {
		log.Println("Test book already exists, skipping...")
	}

	// Test UserSettings
	testSettings := &model.UserSettings{
		UserID:           testUserID,
		Theme:            "dark",
		SidebarCollapsed: false,
		ReaderConfigJSON: `{"fontSize":16,"fontFamily":"Georgia","lineHeight":1.6,"margin":20}`,
	}

	var existingSettings model.UserSettings
	result = db.First(&existingSettings, "user_id = ?", testUserID)
	if result.Error == gorm.ErrRecordNotFound {
		if err := db.Create(testSettings).Error; err != nil {
			log.Printf("Failed to seed test settings: %v", err)
		} else {
			log.Println("Created test user settings")
		}
	}

	log.Println("Test data seeding completed")
}
