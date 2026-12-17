package services

import (
	"github.com/go-i2p/go-i2p/lib/config"
)

type ConfigService struct{}

type ConfigSnapshot struct {
	BaseDir                   string `json:"baseDir"`
	WorkingDir                string `json:"workingDir"`
	RouterInfoFile            string `json:"routerInfoFile"`
	MaxBandwidth              uint64 `json:"maxBandwidth"`
	MaxBandwidthIn            uint64 `json:"maxBandwidthIn"`
	MaxBandwidthOut           uint64 `json:"maxBandwidthOut"`
	BandwidthTier             string `json:"bandwidthTier"`
	SharePercentage           int    `json:"sharePercentage"`
	MaxConnections            int    `json:"maxConnections"`
	MaxConcurrentSessions     int    `json:"maxConcurrentSessions"`
	AcceptTunnels             bool   `json:"acceptTunnels"`
	Testnet                   bool   `json:"testnet"`
	Hidden                    bool   `json:"hidden"`
	UpnpEnabled               bool   `json:"upnpEnabled"`
	ExternalAddress           string `json:"externalAddress"`
	RouterInfoRefreshInterval string `json:"routerInfoRefreshInterval"`
	MessageExpirationTime     string `json:"messageExpirationTime"`
}

// GetConfig returns the current router configuration snapshot.
func (s *ConfigService) GetConfig() ConfigSnapshot {
	cfg := config.GetRouterConfig()
	return ConfigSnapshot{
		BaseDir:                   cfg.BaseDir,
		WorkingDir:                cfg.WorkingDir,
		RouterInfoFile:            cfg.RouterInfoFile,
		MaxBandwidth:              cfg.MaxBandwidth,
		MaxBandwidthIn:            cfg.MaxBandwidthIn,
		MaxBandwidthOut:           cfg.MaxBandwidthOut,
		BandwidthTier:             cfg.BandwidthTier,
		SharePercentage:           cfg.SharePercentage,
		MaxConnections:            cfg.MaxConnections,
		MaxConcurrentSessions:     cfg.MaxConcurrentSessions,
		AcceptTunnels:             cfg.AcceptTunnels,
		Testnet:                   cfg.Testnet,
		Hidden:                    cfg.Hidden,
		UpnpEnabled:               cfg.UpnpEnabled,
		ExternalAddress:           cfg.ExternalAddress,
		RouterInfoRefreshInterval: cfg.RouterInfoRefreshInterval.String(),
		MessageExpirationTime:     cfg.MessageExpirationTime.String(),
	}
}
