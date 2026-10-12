package migrations

import (
    "github.com/pocketbase/pocketbase/core"
    m "github.com/pocketbase/pocketbase/migrations"
)

func init() {
    m.Register(func(app core.App) error {
        settings := app.Settings()
        settings.RateLimits.Enabled = true
        settings.RateLimits.Rules = append(settings.RateLimits.Rules,
            core.RateLimitRule{Label:"/api/wordbox/ai/", MaxRequests:6, Duration:60},
        )
        return app.Save(settings)
    }, nil)
}
