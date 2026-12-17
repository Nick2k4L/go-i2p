package services

type StatsService struct{}

type StatsSnapshot struct {
	CreatedAt      int64  `json:"created_at"`
	RouterIdentity string `json:"routerIdentity"`
	NetStatsInfo   string `json:"netStatus"`
	NTCP2PeerCount int    `json:"ntcp2peers"`
	SSU2PeerCount  int    `json:"ssu2peers"`
	BwIn           uint64 `json:"bwIn"`
	BwOut          uint64 `json:"bwOut"`
}

func (s *StatsService) GetStats() StatsSnapshot {
	var identity string
	var err error
	r := GetActiveRouter()
	if r == nil {
		return StatsSnapshot{}
	}
	st := r.GetRouter()
	if st == nil {
		return StatsSnapshot{}
	}

	if identity, err = r.GetRouter().GetLocalRouterIdentityHash(); err != nil {
		return StatsSnapshot{}
	}

	in, out := st.GetBandwidthRates()
	return StatsSnapshot{
		NTCP2PeerCount: st.GetNTCP2SessionCount(),
		SSU2PeerCount:  st.GetSSU2SessionCount(),
		BwIn:           in,
		BwOut:          out,
		RouterIdentity: identity,
		CreatedAt:      st.GetCreationTime(),
	}
}
