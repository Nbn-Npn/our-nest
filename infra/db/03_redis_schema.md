# GuardianNet Redis 7.2 Cluster Key Design

## 1. Active Device Telemetry Cache
- **Key Pattern**: `device:location:<device_id>`
- **Type**: Hash (`HSET`)
- **Fields**:
  - `lat`: float64 (Latitude)
  - `lng`: float64 (Longitude)
  - `h3_res10`: string (Hexadecimal representation of H3 Res-10 index)
  - `speed`: float32 (m/s)
  - `heading`: float32 (degrees)
  - `battery`: int (0-100)
  - `motion_state`: string (`STATIONARY`, `WALKING`, `DRIVING`)
  - `updated_at`: int64 (Unix epoch milliseconds)
- **TTL**: 86400 seconds (24 hours)

## 2. Two-Tier Geofence Spatial Indexing (O(1) Screening)
- **Key Pattern**: `geofence:h3:<h3_cell_res10>`
- **Type**: Set (`SADD`)
- **Members**: `<geofence_id>`
- **Usage**:
  ```redis
  SMEMBERS geofence:h3:8a283082a67ffff
  ```
  Returns matching geofence IDs covering this cell. If non-empty, Tier 2 PostGIS check confirms boundary intersection.

## 3. Active WebSockets & WebRTC Signaling Peers
- **Key Pattern**: `peer:session:<device_id>`
- **Type**: String (`SET`)
- **Value**: `<server_node_ip>:<port>`
- **TTL**: 60 seconds (Heartbeat renewed)

## 4. Circle Active Members Set
- **Key Pattern**: `circle:members:<circle_id>`
- **Type**: Set (`SADD`)
- **Members**: `<device_id>`

## 5. Emergency Active Event Lock
- **Key Pattern**: `emergency:active:<device_id>`
- **Type**: String (`SET NX EX 300`)
- **Value**: `<event_id>`
