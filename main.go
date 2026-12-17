package main

import (
	"context"
	"fmt"
	"os"
	"os/signal"
	"runtime/debug"
	"syscall"

	"github.com/go-i2p/go-i2p/lib/cli"
	"github.com/go-i2p/go-i2p/lib/config"
	"github.com/go-i2p/go-i2p/lib/config/cliflags"
	"github.com/go-i2p/go-i2p/lib/config/configcmd"
	startup "github.com/go-i2p/go-i2p/lib/gui"
	"github.com/go-i2p/go-i2p/lib/runner"
	"github.com/go-i2p/go-i2p/lib/tui/tuicmd"
	"github.com/go-i2p/go-i2p/lib/util/logutil"
	"github.com/go-i2p/logger"
	"github.com/spf13/cobra"
	"github.com/spf13/viper"
)

var log = logger.GetGoI2PLogger()

// desktopFlag selects the desktop GUI (Wails) with the router running
// alongside (`go-i2p --desktop`).
var desktopFlag bool

// RootCmd is the top-level cobra command for the go-i2p router.
var RootCmd = &cobra.Command{
	Use:   "go-i2p",
	Short: "I2P Router implementation in Go",
	Run: func(cmd *cobra.Command, args []string) {
		if desktopFlag {
			startup.RunDesktop()
			fmt.Println("exiting....")
			return
		}
		// Wire os.Interrupt/SIGTERM to a cancellable context so that subsystems
		// awaiting ctx.Done() inside router.Run can react to shutdown signals
		// instead of blocking indefinitely on context.Background().
		ctx, cancel := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
		defer cancel()
		runner.RunRouter(ctx)
	},
}

func init() {
	logutil.ApplyDebugI2PEnv()
	cobra.OnInitialize(config.InitConfigOrExit)
	RootCmd.Flags().BoolVar(&desktopFlag, "desktop", false, "launch the desktop GUI (the router runs alongside it)")
	cliflags.RegisterAll(RootCmd)
	if err := cliflags.BindAll(RootCmd, viper.GetViper()); err != nil {
		log.WithError(err).WithFields(logger.Fields{
			"at":    "init",
			"phase": "startup",
		}).Fatal("failed to bind CLI flags to configuration")
	}
}

func main() {
	// I2P-004 top-level backstop for the MAIN goroutine. A panic that reaches
	// here (e.g. during router.Run's synchronous setup path) is logged with a
	// full stack and exits non-zero, instead of dying with an unrecovered
	// panic trace that is hard to correlate with the logs.
	//
	// IMPORTANT Go limitation: recover() only catches panics on the SAME
	// goroutine. A panic on any OTHER goroutine still crashes the process no
	// matter what main() does — those are handled by the per-goroutine recover
	// seams added across lib/transport and go-noise (I2P-004), not by this
	// backstop. This guard is the last line for the main goroutine only.
	defer func() {
		if r := recover(); r != nil {
			log.WithFields(logger.Fields{
				"at":    "main",
				"phase": "runtime",
				"panic": fmt.Sprintf("%v", r),
				"stack": string(debug.Stack()),
			}).Error("recovered from panic on main goroutine; router exiting")
			os.Exit(2)
		}
	}()

	RootCmd.AddCommand(configcmd.New())
	RootCmd.AddCommand(tuicmd.New())
	cli.RegisterI2PControlCommand(RootCmd)
	if err := RootCmd.Execute(); err != nil {
		log.Error(err)
		configcmd.DebugPrintConfig()
		os.Exit(1)
	}
}
