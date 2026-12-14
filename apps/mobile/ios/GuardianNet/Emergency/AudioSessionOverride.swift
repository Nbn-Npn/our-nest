import Foundation
import AVFoundation

/**
 * 6.1 iOS Emergency Voice Call & Speakerphone Override
 * Overrides physical silent switch and Do Not Disturb via AVAudioSession
 */
public class AudioSessionOverride {
    public static let shared = AudioSessionOverride()

    private init() {}

    public func enableForcedSpeakerphone() throws {
        let audioSession = AVAudioSession.sharedInstance()
        try audioSession.setCategory(
            .playAndRecord,
            mode: .voiceChat,
            options: [.overrideOutputAudioPortToSpeaker, .duckOthers]
        )
        try audioSession.setActive(true)
        print("[AudioSessionOverride] Successfully overrode audio session to speakerphone.")
    }

    public func resetAudioSession() {
        do {
            let audioSession = AVAudioSession.sharedInstance()
            try audioSession.setActive(false, options: .notifyOthersOnDeactivation)
        } catch {
            print("[AudioSessionOverride] Reset error: \(error)")
        }
    }
}
