package runner

import (
	"context"
	"fmt"
	"os"

	"github.com/go-i2p/go-i2p/lib/config"
	"github.com/go-i2p/go-i2p/lib/embedded"
	"github.com/go-i2p/go-i2p/lib/gui/services"
	"github.com/go-i2p/go-i2p/lib/util/signals"
	"github.com/go-i2p/logger"
	"github.com/spf13/viper"
)

var log = logger.GetGoI2PLogger()

// runRouter is the thin main-entry-point that delegates the full router
// lifecycle to lib/embedded. It blocks until shutdown completes.
func RunRouter(ctx context.Context) {
	go signals.Handle()

	routerCfg := config.GetRouterConfig()
	router, err := embedded.NewStandardEmbeddedRouter(routerCfg)

	// set it to our currentRouter...
	services.SetActiveRouter(router)
	if err != nil {
		log.WithError(err).WithFields(logger.Fields{
			"phase":       "initialization",
			"reason":      "failed to create embedded router",
			"suggestion":  "check configuration values and system resources",
			"config_file": viper.ConfigFileUsed(),
		}).Errorf("failed to create i2p router: %s", err)
		os.Exit(1)
	}

	if err := router.Run(ctx); err != nil {
		log.WithError(err).WithFields(logger.Fields{
			"phase":      "runtime",
			"reason":     "router exited with error",
			"error_type": fmt.Sprintf("%T", err),
			"suggestion": "check logs for more details",
		}).Errorf("i2p router error: %s", err)
		os.Exit(1)
	}
}
