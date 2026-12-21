package main

import (
	"encoding/json"
	"io"
	"log"
	"net/http"
	"os"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/gorilla/websocket"
	"github.com/guardiannet/backend/internal/domain"
	h3utils "github.com/guardiannet/backend/internal/h3"
	"github.com/guardiannet/backend/internal/repository"
	"github.com/guardiannet/backend/internal/signaling"
)

var wsUpgrader = websocket.Upgrader{
	CheckOrigin: func(r *http.Request) bool { return true },
}

type GatewayServer struct {
	redisClient  *repository.RedisClient
	signalingHub *signaling.SignalingHub
}

func main() {
	port := os.Getenv("PORT")
	if port == "" {
		port = "8080"
	}

	redisAddr := os.Getenv("REDIS_ADDR")
	if redisAddr == "" {
		redisAddr = "localhost:6379"
	}

	redisClient := repository.NewRedisClient(redisAddr, "", 0)
	sigHub := signaling.NewSignalingHub()

	srv := &GatewayServer{
		redisClient:  redisClient,
		signalingHub: sigHub,
	}

	gin.SetMode(gin.ReleaseMode)
	router := gin.Default()

	// CORS middleware
	router.Use(func(c *gin.Context) {
		c.Writer.Header().Set("Access-Control-Allow-Origin", "*")
		c.Writer.Header().Set("Access-Control-Allow-Methods", "POST, GET, OPTIONS, PUT, DELETE")
		c.Writer.Header().Set("Access-Control-Allow-Headers", "Content-Type, Authorization, X-Device-Id")
		if c.Request.Method == "OPTIONS" {
			c.AbortWithStatus(http.StatusNoContent)
			return
		}
		c.Next()
	})

	router.GET("/healthz", func(c *gin.Context) {
		c.JSON(http.StatusOK, gin.H{
			"status":    "UP",
			"service":   "guardian-gateway",
			"timestamp": time.Now().UnixMilli(),
		})
	})

	// WebSockets
	router.GET("/ws/telemetry", srv.handleTelemetryWS)
	router.GET("/ws/signaling", func(c *gin.Context) {
		srv.signalingHub.HandleSignalingWS(c.Writer, c.Request)
	})

	// REST Endpoints
	v1 := router.Group("/api/v1")
	{
		v1.POST("/telemetry/ping", srv.handleHTTPPing)
		v1.POST("/tamper/last-gasp", srv.handleLastGaspPacket)
		v1.POST("/emergency/sos", srv.handleSOSAlert)
		v1.GET("/device/:device_id/latest", srv.handleGetLatestLocation)
	}

	log.Printf("[GuardianNet Gateway] High-Concurrency Ingestion Gateway listening on :%s", port)
	if err := router.Run(":" + port); err != nil {
		log.Fatalf("Server failed: %v", err)
	}
}

func (s *GatewayServer) handleHTTPPing(c *gin.Context) {
	var ping domain.LocationPing
	if err := c.ShouldBindJSON(&ping); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}

	// Compute H3 index if missing
	if ping.H3Res10Index == "" {
		ping.H3Res10Index = h3utils.LatLngToH3Index(ping.Latitude, ping.Longitude, h3utils.H3ResolutionFine)
	}
	if ping.TimestampMs == 0 {
		ping.TimestampMs = uint64(time.Now().UnixMilli())
	}

	// Cache in Redis
	_ = s.redisClient.UpdateDeviceLocation(c.Request.Context(), &ping)

	c.JSON(http.StatusOK, gin.H{
		"acknowledged": true,
		"h3_index":     ping.H3Res10Index,
		"server_time":  time.Now().UnixMilli(),
	})
}

// handleLastGaspPacket parses raw 32-byte dense emergency payload from intent listeners
func (s *GatewayServer) handleLastGaspPacket(c *gin.Context) {
	rawBytes, err := io.ReadAll(c.Request.Body)
	if err != nil || len(rawBytes) != 32 {
		// Fallback to JSON if client sent JSON (rawBytes already consumed body stream)
		var alert domain.TamperAlert
		if jsonErr := json.Unmarshal(rawBytes, &alert); jsonErr == nil && alert.DeviceID != "" {
			log.Printf("[Tamper] Received JSON Tamper Alert: Device=%s, Event=%s", alert.DeviceID, alert.EventType.StatusCode())
			c.JSON(http.StatusOK, gin.H{
				"acknowledged":           true,
				"dashboard_status_code": alert.EventType.StatusCode(),
			})
			return
		}
		c.JSON(http.StatusBadRequest, gin.H{"error": "expected 32-byte binary payload or valid JSON"})
		return
	}

	alert, err := h3utils.Parse32ByteLastGaspPacket(rawBytes)
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}

	log.Printf("[Tamper ALERT] 32-byte Last-Gasp Received: Device=%s, Event=%s, Battery=%d%%, Lat=%.4f, Lng=%.4f",
		alert.DeviceID, alert.EventType.StatusCode(), alert.LastBatteryPct, alert.LastLatitude, alert.LastLongitude)

	c.JSON(http.StatusOK, gin.H{
		"acknowledged":           true,
		"device_id":              alert.DeviceID,
		"dashboard_status_code": alert.EventType.StatusCode(),
		"server_time":            time.Now().UnixMilli(),
	})
}

func (s *GatewayServer) handleSOSAlert(c *gin.Context) {
	var sos domain.SOSEvent
	if err := c.ShouldBindJSON(&sos); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}

	log.Printf("[EMERGENCY SOS] Type=%s, Device=%s, Circle=%s, Lat=%.4f, Lng=%.4f",
		sos.EmergencyType, sos.DeviceID, sos.CircleID, sos.Latitude, sos.Longitude)

	c.JSON(http.StatusAccepted, gin.H{
		"event_id":     sos.EventID,
		"status":       "DISPATCHED",
		"webrtc_ready": true,
		"timestamp":    time.Now().UnixMilli(),
	})
}

func (s *GatewayServer) handleGetLatestLocation(c *gin.Context) {
	deviceID := c.Param("device_id")
	cached, err := s.redisClient.GetDeviceLocation(c.Request.Context(), deviceID)
	if err == nil && len(cached) > 0 {
		c.JSON(http.StatusOK, gin.H{
			"device_id":    deviceID,
			"cached":       true,
			"latitude":     cached["lat"],
			"longitude":    cached["lng"],
			"h3_res10":     cached["h3_res10"],
			"speed":        cached["speed"],
			"heading":      cached["heading"],
			"battery":      cached["battery"],
			"motion_state": cached["motion_state"],
			"updated_at":   cached["updated_at"],
		})
		return
	}
	c.JSON(http.StatusOK, gin.H{
		"device_id":  deviceID,
		"cached":     false,
		"status":     "NO_CACHED_LOCATION",
		"updated_at": time.Now().UnixMilli(),
	})
}

func (s *GatewayServer) handleTelemetryWS(c *gin.Context) {
	conn, err := wsUpgrader.Upgrade(c.Writer, c.Request, nil)
	if err != nil {
		log.Printf("[WS] Upgrade failed: %v", err)
		return
	}
	defer conn.Close()

	for {
		_, msg, err := conn.ReadMessage()
		if err != nil {
			break
		}

		var ping domain.LocationPing
		if err := json.Unmarshal(msg, &ping); err == nil {
			if ping.H3Res10Index == "" {
				ping.H3Res10Index = h3utils.LatLngToH3Index(ping.Latitude, ping.Longitude, h3utils.H3ResolutionFine)
			}
			_ = s.redisClient.UpdateDeviceLocation(c.Request.Context(), &ping)

			// Reply ACK with server timestamp for telemetry latency measurement (<800ms)
			ack := map[string]interface{}{
				"type":        "ack",
				"device_id":   ping.DeviceID,
				"server_time": time.Now().UnixMilli(),
				"h3_index":    ping.H3Res10Index,
			}
			ackBytes, _ := json.Marshal(ack)
			_ = conn.WriteMessage(websocket.TextMessage, ackBytes)
		}
	}
}
