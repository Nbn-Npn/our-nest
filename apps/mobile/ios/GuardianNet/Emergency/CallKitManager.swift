import Foundation
import CallKit

public class CallKitManager: NSObject, CXProviderDelegate {
    public static let shared = CallKitManager()

    private var provider: CXProvider?

    private override init() {
        super.init()
        let config = CXProviderConfiguration()
        config.supportsVideo = false
        config.maximumCallsPerCallGroup = 1
        config.supportedHandleTypes = [.phoneNumber, .generic]
        config.includesCallsInRecents = false

        provider = CXProvider(configuration: config)
        provider?.setDelegate(self, queue: nil)
    }

    public func reportIncomingEmergencyCall(uuid: UUID, callerName: String) {
        let update = CXCallUpdate()
        update.remoteHandle = CXHandle(type: .generic, value: callerName)
        update.hasVideo = false

        provider?.reportNewIncomingCall(with: uuid, update: update) { error in
            if let error = error {
                print("[CallKit] Error reporting incoming call: \(error)")
            } else {
                print("[CallKit] Incoming emergency call displayed successfully")
            }
        }
    }

    public func providerDidReset(_ provider: CXProvider) {}

    public func provider(_ provider: CXProvider, perform action: CXAnswerCallAction) {
        do {
            try AudioSessionOverride.shared.enableForcedSpeakerphone()
            action.fulfill()
        } catch {
            action.fail()
        }
    }

    public func provider(_ provider: CXProvider, perform action: CXEndCallAction) {
        AudioSessionOverride.shared.resetAudioSession()
        action.fulfill()
    }
}
