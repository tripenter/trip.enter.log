package controller

import (
	"database/sql"
	"log"
	"net/http"
	"strings"

	"tripREST/model"

	"github.com/gin-gonic/gin"
)

const menuAdminLevelMax = 100 // UA_Level < 100 → 메뉴관리 허용

type setMenuActiveRequest struct {
	ID       int64 `json:"id"`
	IsActive *bool `json:"isActive"`
}

type setMenuYoutubeRequest struct {
	ID         int64   `json:"id"`
	YoutubeUrl *string `json:"youtubeUrl"`
}

type updateMenuRequest struct {
	ID         int64   `json:"id"`
	Title      string  `json:"title"`
	Place      string  `json:"place"`
	Subtitle   string  `json:"subtitle"`
	RegionID   *int64  `json:"regionId"`
	YoutubeUrl *string `json:"youtubeUrl"`
}

func requireMenuAdmin(c *gin.Context) *sessionPayload {
	s := requireAccountSession(c)
	if s == nil {
		return nil
	}
	level, err := model.GetUserLevel(db, s.AccountID)
	if err != nil {
		log.Printf("GetUserLevel: %v", err)
		c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to check permission"})
		return nil
	}
	if level >= menuAdminLevelMax {
		c.JSON(http.StatusForbidden, gin.H{
			"error":   "forbidden",
			"message": "메뉴관리 권한이 없습니다.",
		})
		return nil
	}
	return s
}

// AdminMenuList returns all WebMenu rows as a tree (active + inactive).
// Route: POST /rest/admin/menu/list
func AdminMenuList(c *gin.Context) {
	if requireMenuAdmin(c) == nil {
		return
	}
	if db == nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "database not initialized"})
		return
	}

	rows, err := db.Query(`
		SELECT
			WM_Id, WM_ParentId, WM_Title, WM_Place, WM_Subtitle, WM_Folder,
			WM_RegionId, WM_YoutubeUrl, WM_SortOrder, WM_IsActive
		FROM WebMenu
		ORDER BY WM_SortOrder ASC, WM_Id ASC
	`)
	if err != nil {
		log.Printf("AdminMenuList query failed: %v", err)
		c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to load menus"})
		return
	}
	defer rows.Close()

	flat := make([]model.AdminMenuItem, 0)
	for rows.Next() {
		var item model.AdminMenuItem
		var parentID sql.NullInt64
		var subtitle sql.NullString
		var folder sql.NullString
		var regionID sql.NullInt64
		var youtubeURL sql.NullString
		var active int
		if err := rows.Scan(
			&item.ID,
			&parentID,
			&item.Title,
			&item.Place,
			&subtitle,
			&folder,
			&regionID,
			&youtubeURL,
			&item.SortOrder,
			&active,
		); err != nil {
			log.Printf("AdminMenuList scan failed: %v", err)
			c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to read menus"})
			return
		}
		if parentID.Valid {
			v := parentID.Int64
			item.ParentID = &v
		}
		if subtitle.Valid {
			v := subtitle.String
			item.Subtitle = &v
		}
		if folder.Valid {
			v := folder.String
			item.Folder = &v
		}
		if regionID.Valid {
			v := regionID.Int64
			item.RegionID = &v
		}
		if youtubeURL.Valid {
			item.YoutubeUrl = strings.TrimSpace(youtubeURL.String)
		}
		item.IsActive = active != 0
		if strings.TrimSpace(item.Place) == "" {
			item.Place = item.Title
		}
		item.Children = []model.AdminMenuItem{}
		flat = append(flat, item)
	}
	if err := rows.Err(); err != nil {
		log.Printf("AdminMenuList rows error: %v", err)
		c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to load menus"})
		return
	}

	c.JSON(http.StatusOK, model.AdminMenuListResponse{Menus: buildAdminMenuTree(flat)})
}

// AdminMenuSetActive updates WM_IsActive for one menu.
// Route: POST /rest/admin/menu/active
func AdminMenuSetActive(c *gin.Context) {
	if requireMenuAdmin(c) == nil {
		return
	}

	var req setMenuActiveRequest
	if err := c.ShouldBindJSON(&req); err != nil || req.ID <= 0 || req.IsActive == nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "id and isActive required"})
		return
	}

	if err := model.UpdateWebMenuActive(db, req.ID, *req.IsActive); err != nil {
		log.Printf("AdminMenuSetActive: %v", err)
		if strings.Contains(err.Error(), "not found") {
			c.JSON(http.StatusNotFound, gin.H{"error": "menu not found"})
			return
		}
		c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to update menu"})
		return
	}

	c.JSON(http.StatusOK, gin.H{
		"ok":       true,
		"id":       req.ID,
		"isActive": *req.IsActive,
	})
}

// AdminMenuSetYoutube updates WM_YoutubeUrl for one menu.
// Route: POST /rest/admin/menu/youtube
func AdminMenuSetYoutube(c *gin.Context) {
	if requireMenuAdmin(c) == nil {
		return
	}

	var req setMenuYoutubeRequest
	if err := c.ShouldBindJSON(&req); err != nil || req.ID <= 0 || req.YoutubeUrl == nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "id and youtubeUrl required"})
		return
	}

	url := strings.TrimSpace(*req.YoutubeUrl)
	if err := model.UpdateWebMenuYoutubeUrl(db, req.ID, url); err != nil {
		log.Printf("AdminMenuSetYoutube: %v", err)
		if strings.Contains(err.Error(), "not found") {
			c.JSON(http.StatusNotFound, gin.H{"error": "menu not found"})
			return
		}
		c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to update youtube url"})
		return
	}

	c.JSON(http.StatusOK, gin.H{
		"ok":         true,
		"id":         req.ID,
		"youtubeUrl": url,
	})
}

// AdminMenuRegions returns active MapRegion rows for the region combobox.
// Route: POST /rest/admin/menu/regions
func AdminMenuRegions(c *gin.Context) {
	if requireMenuAdmin(c) == nil {
		return
	}
	regions, err := model.ListActiveMapRegions(db)
	if err != nil {
		log.Printf("AdminMenuRegions: %v", err)
		c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to load regions"})
		return
	}
	c.JSON(http.StatusOK, gin.H{"regions": regions})
}

// AdminMenuUpdate updates editable fields for one child menu.
// Route: POST /rest/admin/menu/update
func AdminMenuUpdate(c *gin.Context) {
	if requireMenuAdmin(c) == nil {
		return
	}

	var req updateMenuRequest
	if err := c.ShouldBindJSON(&req); err != nil || req.ID <= 0 {
		c.JSON(http.StatusBadRequest, gin.H{"error": "id required"})
		return
	}
	youtube := ""
	if req.YoutubeUrl != nil {
		youtube = *req.YoutubeUrl
	}
	in := model.WebMenuUpdateInput{
		Title:      req.Title,
		Place:      req.Place,
		Subtitle:   req.Subtitle,
		RegionID:   req.RegionID,
		YoutubeUrl: youtube,
	}
	if err := model.UpdateWebMenuDetails(db, req.ID, in); err != nil {
		log.Printf("AdminMenuUpdate: %v", err)
		msg := err.Error()
		if strings.Contains(msg, "title and place required") {
			c.JSON(http.StatusBadRequest, gin.H{"error": "title and place required", "message": "제목과 장소는 필수입니다."})
			return
		}
		if strings.Contains(msg, "region not found") {
			c.JSON(http.StatusBadRequest, gin.H{"error": "region not found", "message": "선택한 지역을 찾을 수 없습니다."})
			return
		}
		if strings.Contains(msg, "not found") {
			c.JSON(http.StatusNotFound, gin.H{"error": "menu not found"})
			return
		}
		c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to update menu"})
		return
	}

	c.JSON(http.StatusOK, gin.H{"ok": true, "id": req.ID})
}

func buildAdminMenuTree(flat []model.AdminMenuItem) []model.AdminMenuItem {
	byID := make(map[int64]*model.AdminMenuItem, len(flat))
	ordered := make([]*model.AdminMenuItem, 0, len(flat))

	for i := range flat {
		node := new(model.AdminMenuItem)
		*node = flat[i]
		node.Children = []model.AdminMenuItem{}
		byID[node.ID] = node
		ordered = append(ordered, node)
	}

	for _, node := range ordered {
		if node.ParentID == nil {
			continue
		}
		parent, ok := byID[*node.ParentID]
		if !ok {
			continue
		}
		parent.Children = append(parent.Children, *node)
	}

	final := make([]model.AdminMenuItem, 0)
	seen := make(map[int64]struct{})
	for _, node := range ordered {
		isRoot := node.ParentID == nil
		if !isRoot {
			_, ok := byID[*node.ParentID]
			isRoot = !ok
		}
		if !isRoot {
			continue
		}
		if _, dup := seen[node.ID]; dup {
			continue
		}
		seen[node.ID] = struct{}{}
		final = append(final, *byID[node.ID])
	}
	return final
}
