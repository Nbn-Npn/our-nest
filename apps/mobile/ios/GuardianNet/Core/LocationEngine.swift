import Foundation
import CoreLocation
import CoreMotion

/**
 * 4.2 iOS LocationEngine
 * Implements adaptive background location tracking based on CMMotionActivityManager
 */
public class LocationEngine: NSObject, CLLocationManagerDelegate {
    public static let shared = LocationEngine()

    private let locationManager = CLLocationManager()
    private let motionManager = CMMotionActivityManager()
    private let motionQueue = OperationQueue()

    private override init() {
        super.init()
        locationManager.delegate = self
        locationManager.allowsBackgroundLocationUpdates = true
        locationManager.pausesLocationUpdatesAutomatically = false
    }

    public func startAdaptiveTracking() {
        locationManager.requestAlwaysAuthorization()

        if CMMotionActivityManager.isActivityAvailable() {
            motionManager.startActivityUpdates(to: motionQueue) { [weak self] activity in
                guard let activity = activity else { return }
                DispatchQueue.main.async {
                    self?.handleMotionTransition(activity: activity)
                }
            }
        } else {
            locationManager.startUpdatingLocation()
        }
    }

    private func handleMotionTransition(activity: CMMotionActivity) {
        if activity.automotive {
            // Driving: Upgrade to high-frequency GPS ping every 3-5s
            locationManager.stopMonitoringSignificantLocationChanges()
            locationManager.desiredAccuracy = kCLLocationAccuracyBestForNavigation
            locationManager.distanceFilter = 5.0
            locationManager.startUpdatingLocation()
        } else if activity.walking || activity.running {
            // Walking: Balanced power, ping every 30-60s or >30m
            locationManager.stopMonitoringSignificantLocationChanges()
            locationManager.desiredAccuracy = kCLLocationAccuracyNearestTenMeters
            locationManager.distanceFilter = 30.0
            locationManager.startUpdatingLocation()
        } else if activity.stationary {
            // Stationary: Passive cell/Wi-Fi scan (~0.1% / hour)
            locationManager.stopUpdatingLocation()
            locationManager.startMonitoringSignificantLocationChanges()
        }
    }

    public func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
        guard let latestLocation = locations.last else { return }
        // Broadcast location ping to telemetry pipeline
        print("[iOS LocationEngine] Location update: \(latestLocation.coordinate.latitude), \(latestLocation.coordinate.longitude)")
    }
}
