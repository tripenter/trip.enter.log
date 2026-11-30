package model

import (
	"database/sql"
	"fmt"
	"strings"
)

// MapRegion is a row from the MapRegion master table.
type MapRegion struct {
	ID      int64  `json:"id"`
	MapCode string `json:"map_code"`
	Name    string `json:"name"`
	Kind    string `json:"kind"`
}

// ResolveMapRegionByCode looks up an active MapRegion by GeoJSON / map code.
func ResolveMapRegionByCode(db *sql.DB, mapCode string) (*MapRegion, error) {
	if db == nil {
		return nil, fmt.Errorf("database not initialized")
	}
	mapCode = strings.TrimSpace(mapCode)
	if mapCode == "" {
		return nil, fmt.Errorf("map code required")
	}
	var r MapRegion
	err := db.QueryRow(`
		SELECT MR_Id, MR_MapCode, MR_Name, MR_Kind
		FROM MapRegion
		WHERE MR_MapCode = ? AND MR_IsActive = 1
		LIMIT 1
	`, mapCode).Scan(&r.ID, &r.MapCode, &r.Name, &r.Kind)
	if err == sql.ErrNoRows {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return &r, nil
}

// ResolveMapRegionByID looks up an active MapRegion by MR_Id.
func ResolveMapRegionByID(db *sql.DB, id int64) (*MapRegion, error) {
	if db == nil {
		return nil, fmt.Errorf("database not initialized")
	}
	if id <= 0 {
		return nil, fmt.Errorf("invalid region id")
	}
	var r MapRegion
	err := db.QueryRow(`
		SELECT MR_Id, MR_MapCode, MR_Name, MR_Kind
		FROM MapRegion
		WHERE MR_Id = ? AND MR_IsActive = 1
		LIMIT 1
	`, id).Scan(&r.ID, &r.MapCode, &r.Name, &r.Kind)
	if err == sql.ErrNoRows {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return &r, nil
}
