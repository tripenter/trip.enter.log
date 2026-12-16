package model

import (
	"database/sql"
	"fmt"
	"strings"
	"time"
)

// WebMenuItem is a WebMenu row exposed to the client.
type WebMenuItem struct {
	ID         int64         `json:"id"`
	ParentID   *int64        `json:"parentId"`
	Title      string        `json:"title"`
	Place      string        `json:"place"`
	Subtitle   *string       `json:"subtitle,omitempty"`
	Folder     *string       `json:"folder"`
	RegionID   *int64        `json:"regionId,omitempty"`
	RegionCode *string       `json:"regionCode,omitempty"`
	Region     *string       `json:"region,omitempty"`
	YoutubeUrl *string       `json:"youtubeUrl,omitempty"`
	SortOrder  int           `json:"sortOrder"`
	IsActive   bool          `json:"isActive,omitempty"`
	Children   []WebMenuItem `json:"children,omitempty"`
}

// GetMenuResponse is the POST /rest/get/menu response body.
type GetMenuResponse struct {
	Menus []WebMenuItem `json:"menus"`
}

// AdminMenuItem is a WebMenu row for menu management (includes inactive).
type AdminMenuItem struct {
	ID         int64           `json:"id"`
	ParentID   *int64          `json:"parentId"`
	Title      string          `json:"title"`
	Place      string          `json:"place"`
	Subtitle   *string         `json:"subtitle,omitempty"`
	Folder     *string         `json:"folder"`
	RegionID   *int64          `json:"regionId"`
	YoutubeUrl string          `json:"youtubeUrl"`
	SortOrder  int             `json:"sortOrder"`
	IsActive   bool            `json:"isActive"`
	Children   []AdminMenuItem `json:"children"`
}

// WebMenuUpdateInput is the editable child-menu payload.
type WebMenuUpdateInput struct {
	Title      string
	Place      string
	Subtitle   string
	RegionID   *int64
	YoutubeUrl string
}

// AdminMenuListResponse is POST /rest/admin/menu/list body.
type AdminMenuListResponse struct {
	Menus []AdminMenuItem `json:"menus"`
}

// UpdateWebMenuActive sets WM_IsActive for one menu row.
func UpdateWebMenuActive(db *sql.DB, menuID int64, active bool) error {
	if db == nil {
		return fmt.Errorf("database not initialized")
	}
	if menuID <= 0 {
		return fmt.Errorf("invalid menu id")
	}
	flag := 0
	if active {
		flag = 1
	}
	res, err := db.Exec(`
		UPDATE WebMenu
		SET WM_IsActive = ?, WM_UpdatedAt = ?
		WHERE WM_Id = ?
	`, flag, time.Now(), menuID)
	if err != nil {
		return fmt.Errorf("update WebMenu active: %w", err)
	}
	n, err := res.RowsAffected()
	if err != nil {
		return err
	}
	if n == 0 {
		return fmt.Errorf("menu not found")
	}
	return nil
}

// UpdateWebMenuYoutubeUrl sets WM_YoutubeUrl (empty clears to NULL).
func UpdateWebMenuYoutubeUrl(db *sql.DB, menuID int64, youtubeURL string) error {
	if db == nil {
		return fmt.Errorf("database not initialized")
	}
	if menuID <= 0 {
		return fmt.Errorf("invalid menu id")
	}
	youtubeURL = strings.TrimSpace(youtubeURL)
	var value interface{}
	if youtubeURL == "" {
		value = nil
	} else {
		value = youtubeURL
	}
	res, err := db.Exec(`
		UPDATE WebMenu
		SET WM_YoutubeUrl = ?, WM_UpdatedAt = ?
		WHERE WM_Id = ?
	`, value, time.Now(), menuID)
	if err != nil {
		return fmt.Errorf("update WebMenu youtube: %w", err)
	}
	n, err := res.RowsAffected()
	if err != nil {
		return err
	}
	if n == 0 {
		return fmt.Errorf("menu not found")
	}
	return nil
}

// UpdateWebMenuDetails updates title/place/subtitle/region/youtube for one menu.
func UpdateWebMenuDetails(db *sql.DB, menuID int64, in WebMenuUpdateInput) error {
	if db == nil {
		return fmt.Errorf("database not initialized")
	}
	if menuID <= 0 {
		return fmt.Errorf("invalid menu id")
	}
	title := strings.TrimSpace(in.Title)
	place := strings.TrimSpace(in.Place)
	if title == "" || place == "" {
		return fmt.Errorf("title and place required")
	}
	subtitle := strings.TrimSpace(in.Subtitle)
	youtubeURL := strings.TrimSpace(in.YoutubeUrl)

	var regionID interface{}
	var regionName interface{}
	if in.RegionID != nil && *in.RegionID > 0 {
		mr, err := ResolveMapRegionByID(db, *in.RegionID)
		if err != nil {
			return err
		}
		if mr == nil {
			return fmt.Errorf("region not found")
		}
		regionID = mr.ID
		regionName = mr.Name
	} else {
		regionID = nil
		regionName = nil
	}

	var youtubeValue interface{}
	if youtubeURL == "" {
		youtubeValue = nil
	} else {
		youtubeValue = youtubeURL
	}
	var subtitleValue interface{}
	if subtitle == "" {
		subtitleValue = nil
	} else {
		subtitleValue = subtitle
	}

	res, err := db.Exec(`
		UPDATE WebMenu
		SET WM_Title = ?,
		    WM_Place = ?,
		    WM_Subtitle = ?,
		    WM_RegionId = ?,
		    WM_Region = ?,
		    WM_YoutubeUrl = ?,
		    WM_UpdatedAt = ?
		WHERE WM_Id = ?
	`, title, place, subtitleValue, regionID, regionName, youtubeValue, time.Now(), menuID)
	if err != nil {
		return fmt.Errorf("update WebMenu details: %w", err)
	}
	n, err := res.RowsAffected()
	if err != nil {
		return err
	}
	if n == 0 {
		return fmt.Errorf("menu not found")
	}
	return nil
}
