package domain

import "time"

type MotionState int

const (
	Stationary MotionState = iota
	Walking
	Driving
	HighSpeedTransit
)

func (m MotionState) String() string {
	switch m {
	case Stationary:
		return "STATIONARY"
	case Walking:
		return "WALKING"
	case Driving:
		return "DRIVING"
	case HighSpeedTransit:
		return "HIGH_SPEED_TRANSIT"
	default:
		return "UNKNOWN"
	}
}

type UserRole string

const (
	RoleParent     UserRole = "PARENT"
	RoleChild      UserRole = "CHILD"
	RoleTeen       UserRole = "TEEN"
	RolePetTracker UserRole = "PET_TRACKER"
)

type LocationPing struct {
	DeviceID      string      `json:"device_id"`
	CircleID      string      `json:"circle_id"`
	TimestampMs   uint64      `json:"timestamp_epoch_ms"`
	Latitude      float64     `json:"latitude"`
	Longitude     float64     `json:"longitude"`
	AltitudeM     float32     `json:"altitude_meters"`
	AccuracyM     float32     `json:"horizontal_accuracy_meters"`
	SpeedMps      float32     `json:"speed_mps"`
	HeadingDeg    float32     `json:"heading_degrees"`
	BatteryPct    uint32      `json:"battery_percentage"`
	MotionState   MotionState `json:"motion_state"`
	H3Res10Index  string      `json:"h3_res10_index"`
}

type EvasionEvent int

const (
	AirplaneModeToggled EvasionEvent = iota
	CellularDataDisabled
	LocationPermissionsRevoked
	SystemShutdownInitiated
	ForceStopExecuted
	BatteryDepleted
	WiFiDisconnected
)

func (e EvasionEvent) StatusCode() string {
	switch e {
	case AirplaneModeToggled:
		return "AIRPLANE_MODE_ON"
	case CellularDataDisabled:
		return "CELLULAR_DATA_OFF"
	case LocationPermissionsRevoked:
		return "LOCATION_PERM_REVOKED"
	case SystemShutdownInitiated:
		return "SYSTEM_SHUTDOWN"
	case ForceStopExecuted:
		return "FORCE_STOPPED"
	case BatteryDepleted:
		return "BATTERY_DEPLETED"
	default:
		return "UNKNOWN_TAMPER"
	}
}

type TamperAlert struct {
	DeviceID      string       `json:"device_id"`
	CircleID      string       `json:"circle_id"`
	TimestampMs   uint64       `json:"timestamp_epoch_ms"`
	EventType     EvasionEvent `json:"event_type"`
	LastBatteryPct uint32      `json:"last_battery_pct"`
	LastLatitude  float64      `json:"last_known_latitude"`
	LastLongitude float64      `json:"last_known_longitude"`
	RawBytes      []byte       `json:"raw_bytes,omitempty"`
}

type Geofence struct {
	ID        string    `json:"geofence_id"`
	CircleID  string    `json:"circle_id"`
	Name      string    `json:"name"`
	Type      string    `json:"type"`
	H3Cells   []string  `json:"h3_cells"`
	IsActive  bool      `json:"is_active"`
	CreatedAt time.Time `json:"created_at"`
}

type SOSEvent struct {
	EventID              string                 `json:"event_id"`
	DeviceID             string                 `json:"device_id"`
	CircleID             string                 `json:"circle_id"`
	EmergencyType        string                 `json:"emergency_type"`
	Status               string                 `json:"status"`
	TimestampMs          uint64                 `json:"timestamp_epoch_ms"`
	Latitude             float64                `json:"latitude"`
	Longitude            float64                `json:"longitude"`
	SpeedMps             float32                `json:"speed_mps"`
	BatteryPct           uint32                 `json:"battery_pct"`
	AudioStreamSessionID string                 `json:"audio_stream_session_id"`
	CrashFeatures        map[string]interface{} `json:"crash_features,omitempty"`
}
