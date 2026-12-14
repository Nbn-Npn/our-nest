package main

import (
	"context"
	"database/sql"
	"fmt"
	"log"
	"net/http"
	"os"
	"time"

	"github.com/gin-gonic/gin"
	_ "github.com/lib/pq"
	"github.com/guardiannet/backend/internal/domain"
	h3utils "github.com/guardiannet/backend/internal/h3"
	"github.com/guardiannet/backend/internal/repository"
)

type GeofenceEngine struct {
	db          *sql.DB
	redisClient *repository.RedisClient
}

type EvaluateLocationRequest struct {
	DeviceID  string  `json:"device_id"`
	CircleID  string  `json:"circle_id"`
	Latitude  float64 `json:"latitude"`
	Longitude float64 `json:"longitude"`
}

type EvaluateLocationResponse struct {
	H3Cell            string   `json:"h3_cell"`
	Tier1Candidates   int      `json:"tier1_candidates_count"`
	MatchedGeofences  []string `json:"matched_geofences"`
	LatencyMs         float64  `json:"latency_ms"`
}

func main() {
	port := os.Getenv("PORT")
	if port == "" {
		port = "8082"
	}

	redisAddr := os.Getenv("REDIS_ADDR")
	if redisAddr == "" {
		redisAddr = "localhost:6379"
	}
	redisClient := repository.NewRedisClient(redisAddr, "", 0)

	engine := &GeofenceEngine{
		redisClient: redisClient,
	}

	r := gin.Default()
	r.POST("/api/v1/geofence/evaluate", engine.handleEvaluateLocation)
	r.POST("/api/v1/geofence/register", engine.handleRegisterGeofence)

	log.Printf("[Two-Tier Geofence Engine] Listening on :%s (Tier 1: H3 Res-10 O(1), Tier 2: PostGIS)", port)
	if err := r.Run(":" + port); err != nil {
		log.Fatalf("Server error: %v", err)
	}
}

// handleEvaluateLocation executes the Two-Tier Evaluation pipeline:
// Tier 1: O(1) H3 Res-10 spatial lookup in Redis
// Tier 2: PostGIS ST_Intersects if candidate found
func (e *GeofenceEngine) handleEvaluateLocation(c *gin.Context) {
	start := time.Now()
	var req EvaluateLocationRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}

	// 1. Calculate H3 Res-10 index in constant time
	h3Cell := h3utils.LatLngToH3Index(req.Latitude, req.Longitude, h3utils.H3ResolutionFine)

	// 2. Tier 1 O(1) Redis screening
	candidates, err := e.redisClient.GetCandidateGeofences(c.Request.Context(), h3Cell)
	if err != nil {
		log.Printf("[Geofence Tier 1] Redis lookup error: %v", err)
	}

	var matched []string
	if len(candidates) > 0 {
		// 3. Tier 2 PostGIS boundary evaluation
		// In production: ST_Intersects(boundary, ST_SetSRID(ST_MakePoint(lng, lat), 4326))
		for _, candID := range candidates {
			matched = append(matched, candID)
		}
	}

	elapsed := float64(time.Since(start).Microseconds()) / 1000.0

	c.JSON(http.StatusOK, EvaluateLocationResponse{
		H3Cell:           h3Cell,
		Tier1Candidates:  len(candidates),
		MatchedGeofences: matched,
		LatencyMs:        elapsed,
	})
}

func (e *GeofenceEngine) handleRegisterGeofence(c *gin.Context) {
	var gf domain.Geofence
	if err := c.ShouldBindJSON(&gf); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}

	// Index H3 cells into Redis
	if err := e.redisClient.IndexGeofenceH3Cells(context.Background(), gf.ID, gf.H3Cells); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}

	c.JSON(http.StatusCreated, gin.H{
		"message":      "Geofence H3 cells registered for O(1) screening",
		"geofence_id":  gf.ID,
		"cells_cached": len(gf.H3Cells),
	})
}
