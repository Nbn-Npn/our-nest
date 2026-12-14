import Foundation
import Network
import CoreLocation

/**
 * 5.1 iOS AntiTamperManager
 * Uses NWPathMonitor and CLLocationManagerDelegate to detect evasion events
 */
public class AntiTamperManager: NSObject, CLLocationManagerDelegate {
    public static let shared = AntiTamperManager()

    private let pathMonitor = NWPathMonitor()
    private let monitorQueue = DispatchQueue(label: "com.guardiannet.antitamper")
    private var wasCellularAvailable = true
    private var wasWifiAvailable = true

    private override init() {
        super.init()
    }

    public func startMonitoring() {
        pathMonitor.pathUpdateHandler = { [weak self] path in
            self?.evaluateNetworkPath(path: path)
        }
        pathMonitor.start(queue: monitorQueue)
    }

    private func evaluateNetworkPath(path: NWPath) {
        let isCellularNow = path.usesInterfaceType(.cellular)
        let isWifiNow = path.usesInterfaceType(.wifi)

        if wasCellularAvailable && !isCellularNow {
            print("[AntiTamper] CELLULAR_DATA_OFF detected!")
            dispatchLastGasp(event: 1) // CELLULAR_DATA_DISABLED
        }

        if !isCellularNow && !isWifiNow {
            print("[AntiTamper] AIRPLANE_MODE_ON detected!")
            dispatchLastGasp(event: 0) // AIRPLANE_MODE_TOGGLED
        }

        wasCellularAvailable = isCellularNow
        wasWifiAvailable = isWifiNow
    }

    public func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) {
        switch manager.authorizationStatus {
        case .denied, .restricted:
            print("[AntiTamper] LOCATION_PERM_REVOKED detected!")
            dispatchLastGasp(event: 2) // LOCATION_PERMISSIONS_REVOKED
        default:
            break
        }
    }

    private func dispatchLastGasp(event: UInt8) {
        // Fast-path dispatch 32-byte emergency packet
        print("[AntiTamper] Dispatched Last-Gasp for event code: \(event)")
    }
}
