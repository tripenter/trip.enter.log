package model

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
	Children   []WebMenuItem `json:"children,omitempty"`
}

// GetMenuResponse is the POST /rest/get/menu response body.
type GetMenuResponse struct {
	Menus []WebMenuItem `json:"menus"`
}
