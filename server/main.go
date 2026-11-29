package main

import (
	"log"
	"os"

	_ "github.com/muhammetemrevatan/vocab/server/migrations"
	"github.com/pocketbase/pocketbase"
	"github.com/pocketbase/pocketbase/apis"
	"github.com/pocketbase/pocketbase/core"
	"github.com/pocketbase/pocketbase/plugins/migratecmd"
)

func main() {
	app := pocketbase.New()
	registerAccountHooks(app)
	migratecmd.MustRegister(app, app.RootCmd, migratecmd.Config{})
	app.OnServe().BindFunc(func(event *core.ServeEvent) error {
		registerRoutes(event.Router)
		app.Cron().MustAdd("prunePasswordRecoveryRequests", "17 3 * * *", func() { prunePasswordRecoveryRequests(app) })
		static := apis.Static(os.DirFS("./pb_public"), true)
		event.Router.GET("/{path...}", func(e *core.RequestEvent) error {
			e.Response.Header().Set("Content-Security-Policy", "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' blob:; connect-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'")
			return static(e)
		})
		return event.Next()
	})
	if err := app.Start(); err != nil {
		log.Fatal(err)
	}
}
