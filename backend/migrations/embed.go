package migrations

import "embed"

// Files embeds all SQL migration files so migrations work cleanly both locally and in Docker/VPS.
//
//go:embed *.sql
var Files embed.FS
