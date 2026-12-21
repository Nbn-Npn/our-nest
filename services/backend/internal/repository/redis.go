package repository

import (
	"context"
	"fmt"
	"time"

	"github.com/guardiannet/backend/internal/domain"
	"github.com/redis/go-redis/v9"
)

type RedisClient struct {
	client *redis.Client
}

func NewRedisClient(addr, password string, db int) *RedisClient {
	rdb := redis.NewClient(&redis.Options{
		Addr:     addr,
		Password: password,
		DB:       db,
	})
	return &RedisClient{client: rdb}
}

// UpdateDeviceLocation caches live device state in Redis HSET: device:location:<device_id>
func (r *RedisClient) UpdateDeviceLocation(ctx context.Context, ping *domain.LocationPing) error {
	key := fmt.Sprintf("device:location:%s", ping.DeviceID)
	fields := map[string]interface{}{
		"lat":          ping.Latitude,
		"lng":          ping.Longitude,
		"h3_res10":     ping.H3Res10Index,
		"speed":        ping.SpeedMps,
		"heading":      ping.HeadingDeg,
		"battery":      ping.BatteryPct,
		"motion_state": ping.MotionState.String(),
		"updated_at":   ping.TimestampMs,
	}

	pipe := r.client.Pipeline()
	pipe.HSet(ctx, key, fields)
	pipe.Expire(ctx, key, 24*time.Hour)
	_, err := pipe.Exec(ctx)
	return err
}

// GetDeviceLocation retrieves cached live device state from Redis HGETALL
func (r *RedisClient) GetDeviceLocation(ctx context.Context, deviceID string) (map[string]string, error) {
	key := fmt.Sprintf("device:location:%s", deviceID)
	return r.client.HGetAll(ctx, key).Result()
}

// GetCandidateGeofences checks H3 Res-10 cell for intersecting geofences (Tier 1 O(1) screening)
func (r *RedisClient) GetCandidateGeofences(ctx context.Context, h3Cell string) ([]string, error) {
	key := fmt.Sprintf("geofence:h3:%s", h3Cell)
	return r.client.SMembers(ctx, key).Result()
}

// IndexGeofenceH3Cells registers a geofence's H3 Res-10 cells in Redis
func (r *RedisClient) IndexGeofenceH3Cells(ctx context.Context, geofenceID string, cells []string) error {
	pipe := r.client.Pipeline()
	for _, cell := range cells {
		key := fmt.Sprintf("geofence:h3:%s", cell)
		pipe.SAdd(ctx, key, geofenceID)
	}
	_, err := pipe.Exec(ctx)
	return err
}

// SetPeerSession records active signaling peer location
func (r *RedisClient) SetPeerSession(ctx context.Context, deviceID, serverNodeIP string) error {
	key := fmt.Sprintf("peer:session:%s", deviceID)
	return r.client.Set(ctx, key, serverNodeIP, 60*time.Second).Err()
}
