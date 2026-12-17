package startup

import (
	"embed"
	"fmt"
	"os"
	"time"

	"github.com/go-i2p/go-i2p/lib/config"
	"github.com/go-i2p/go-i2p/lib/gui/services"
	"github.com/go-i2p/go-i2p/lib/runner"
	"github.com/go-i2p/logger"
	"github.com/wailsapp/wails/v3/pkg/application"
)

// this file contains what we need to start up the wails application.

//go:embed all:frontend/dist
var assets embed.FS

var log = logger.GetGoI2PLogger()

// routerShutdownGrace bounds the router's graceful shutdown after the GUI exits.
// we can change this, but what is a reasonable time?
const routerShutdownGrace = 60 * time.Second

// newApp builds the Wails application: bound services plus the embedded
// frontend build output. The caller runs it via app.Run().
func newApp() *application.App {
	if err := config.InitConfig(); err != nil {
		log.WithError(err).WithFields(logger.Fields{
			"at":    "gui",
			"phase": "startup",
		}).Warn("config initialization failed; continuing with defaults")
	}

	app := application.New(application.Options{
		Name:        "go-i2p",
		Description: "I2P Router implementation in Go",
		Services: []application.Service{
			// One service per domain (config, stats, ...): every exported
			// method on every registered service is bound into
			// frontend/bindings automatically — no per-method registration.
			application.NewService(&services.ConfigService{}),
			application.NewService(&services.StatsService{}),
		},
		Assets: application.AssetOptions{
			Handler: application.AssetFileServerFS(assets),
		},
		Mac: application.MacOptions{
			ApplicationShouldTerminateAfterLastWindowClosed: true,
		},
	})

	// window sizing and options...
	app.Window.NewWithOptions(application.WebviewWindowOptions{
		Title:           "go-i2p",
		Width:           1000,
		Height:          700,
		URL:             "/",
		DevToolsEnabled: true,
	})

	return app
}

// RunDesktop runs the router AND the GUI together: the router lifecycle runs
// on a background goroutine while the Wails app blocks the main goroutine.
func RunDesktop() {
	fmt.Println("Running desktop versi2on...")
	// init the app...
	app := newApp()
	fmt.Println("App is init.")
	routerDone := make(chan struct{})

	// run the router in a background goroutine, use the apps context, will help us with
	// identifying quits and shutdowns.
	go func() {
		defer close(routerDone)
		runner.RunRouter(app.Context())
	}()

	// Use wails shutdown, to ensure we are attempting to clean up
	app.OnShutdown(func() {
		select {
		case <-routerDone:
		case <-time.After(routerShutdownGrace):
			log.WithFields(logger.Fields{
				"at":    "desktop",
				"phase": "shutdown",
			}).Warn("router shutdown exceeded grace period; exiting")
		}
	})

	if err := app.Run(); err != nil {
		log.WithError(err).WithFields(logger.Fields{
			"at":    "gui",
			"phase": "runtime",
		}).Error("wails application error")
		os.Exit(1)
	}
}
