package model

// UserSettings stores global and reader-specific preferences
type UserSettings struct {
	UserID           string `gorm:"primaryKey;size:255"`
	Theme            string `gorm:"size:20;default:light"` // 'light' or 'dark'
	SidebarCollapsed bool   `gorm:"default:false"`
	ReaderConfigJSON string `gorm:"type:jsonb"` // {fontSize, fontFamily, lineHeight, margin, textAlign, invertColors}
	Version          int    `gorm:"default:1"`

	// Relations
	User User `gorm:"foreignKey:UserID"`
}
