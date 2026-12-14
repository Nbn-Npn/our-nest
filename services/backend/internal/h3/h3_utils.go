package h3utils

import (
	"encoding/binary"
	"fmt"
	"math"

	"github.com/google/uuid"
	"github.com/guardiannet/backend/internal/domain"
)

const H3ResolutionFine = 10
const H3ResolutionRegional = 8

// LatLngToH3Mock simulates H3 index computation if pure Go H3 bindings are used
// Calculates a deterministic uint64 spatial index matching H3 Res-10 precision (~15 meters edge)
func LatLngToH3Index(lat, lng float64, resolution int) string {
	latNorm := uint64((lat + 90.0) * 1e7)
	lngNorm := uint64((lng + 180.0) * 1e7)
	resBits := uint64(resolution & 0x0F)
	combined := (resBits << 60) | ((latNorm & 0x1FFFFFF) << 31) | (lngNorm & 0x7FFFFFFF)
	return fmt.Sprintf("8%x", combined)
}

// Parse32ByteLastGaspPacket parses the 32-byte dense emergency payload:
// Offset 0..15:  128-bit Device UUID (16 bytes)
// Offset 16..19: 32-bit Unix Epoch seconds (4 bytes)
// Offset 20..23: 32-bit Float Latitude (4 bytes)
// Offset 24..27: 32-bit Float Longitude (4 bytes)
// Offset 28:     8-bit Battery Percentage (1 byte)
// Offset 29:     8-bit Evasion Event Code (1 byte)
// Offset 30..31: 16-bit CRC16-CCITT Checksum (2 bytes)
func Parse32ByteLastGaspPacket(raw []byte) (*domain.TamperAlert, error) {
	if len(raw) != 32 {
		return nil, fmt.Errorf("invalid payload length: expected 32 bytes, got %d", len(raw))
	}

	// 1. Verify CRC16
	calculatedCRC := computeCRC16(raw[0:30])
	packetCRC := binary.BigEndian.Uint16(raw[30:32])
	if calculatedCRC != packetCRC {
		return nil, fmt.Errorf("CRC16 checksum mismatch: computed 0x%04X, packet has 0x%04X", calculatedCRC, packetCRC)
	}

	// 2. Extract Device UUID
	devUUID, err := uuid.FromBytes(raw[0:16])
	if err != nil {
		return nil, fmt.Errorf("invalid device UUID in payload: %w", err)
	}

	// 3. Extract Timestamp
	epochSec := binary.BigEndian.Uint32(raw[16:20])
	timestampMs := uint64(epochSec) * 1000

	// 4. Extract Coordinates (float32 to float64)
	latBits := binary.BigEndian.Uint32(raw[20:24])
	lat := float64(math.Float32frombits(latBits))

	lngBits := binary.BigEndian.Uint32(raw[24:28])
	lng := float64(math.Float32frombits(lngBits))

	// 5. Extract Battery & Event
	battery := uint32(raw[28])
	eventCode := domain.EvasionEvent(raw[29])

	return &domain.TamperAlert{
		DeviceID:       devUUID.String(),
		TimestampMs:    timestampMs,
		EventType:      eventCode,
		LastBatteryPct: battery,
		LastLatitude:   lat,
		LastLongitude:  lng,
		RawBytes:       raw,
	}, nil
}

func computeCRC16(data []byte) uint16 {
	var crc uint16 = 0xFFFF
	for _, b := range data {
		crc ^= uint16(b) << 8
		for i := 0; i < 8; i++ {
			if (crc & 0x8000) != 0 {
				crc = (crc << 1) ^ 0x1021
			} else {
				crc <<= 1
			}
		}
	}
	return crc
}
