package services

import (
	"sync"

	"github.com/go-i2p/go-i2p/lib/embedded"
)

// think there might be a better way to do this, but for now, I like this.
var (
	activeRouterMu sync.Mutex
	activeRouter   *embedded.StandardEmbeddedRouter
)

func SetActiveRouter(r *embedded.StandardEmbeddedRouter) {
	activeRouterMu.Lock()
	defer activeRouterMu.Unlock()
	activeRouter = r
}

func GetActiveRouter() *embedded.StandardEmbeddedRouter {
	activeRouterMu.Lock()
	defer activeRouterMu.Unlock()
	return activeRouter
}
