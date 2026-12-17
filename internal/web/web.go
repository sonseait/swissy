// Package web embeds the built React/Vite UI assets.
package web

import (
	"embed"
	"io/fs"
)

//go:embed all:dist
var distFS embed.FS

// FS returns a filesystem rooted at the compiled web assets.
func FS() fs.FS {
	sub, _ := fs.Sub(distFS, "dist")
	return sub
}
