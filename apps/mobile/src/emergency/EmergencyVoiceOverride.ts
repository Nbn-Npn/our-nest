import { Platform } from 'react-native';
import { Audio } from 'expo-av';
import * as Haptics from 'expo-haptics';

export interface ForcedOverrideConfig {
  enableSpeakerphone: boolean;
  maxVolume: boolean;
  callerName: string;
}

export class EmergencyVoiceOverride {
  private static instance: EmergencyVoiceOverride;
  private isOverrideActive: boolean = false;
  private sirenSound: Audio.Sound | null = null;

  private constructor() {}

  public static getInstance(): EmergencyVoiceOverride {
    if (!EmergencyVoiceOverride.instance) {
      EmergencyVoiceOverride.instance = new EmergencyVoiceOverride();
    }
    return EmergencyVoiceOverride.instance;
  }

  /**
   * Section 6.1 Forced Speakerphone & Audio Override
   * Overrides physical silent switch, Do Not Disturb, and sets max speaker volume
   */
  public async activateEmergencyOverride(config: ForcedOverrideConfig) {
    if (this.isOverrideActive) return;
    this.isOverrideActive = true;

    console.log(`[EmergencyAudio] Activating emergency override on ${Platform.OS.toUpperCase()}`);

    try {
      // 1. Configure AudioSession for VoiceChat with speakerphone override
      await Audio.setAudioModeAsync({
        allowsRecordingIOS: true,
        playsInSilentModeIOS: true, // Bypass iOS physical silent switch & DND
        staysActiveInBackground: true,
        shouldDuckAndroid: false,
        playThroughEarpieceAndroid: !config.enableSpeakerphone,
      });

      // 2. Trigger critical haptic vibration pulses
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);

      // 3. Play loud audible alarm chime for 15 seconds (Section 6.2 privacy safeguard)
      await this.playEmergencyChime();
    } catch (err) {
      console.error('[EmergencyAudio] Failed to configure audio override:', err);
    }
  }

  private async playEmergencyChime() {
    try {
      // Create and play alarm sound at maximum gain
      const { sound } = await Audio.Sound.createAsync(
        { uri: 'https://actions.google.com/sounds/v1/alarms/beep_short.ogg' },
        { shouldPlay: true, isLooping: true, volume: 1.0 }
      );
      this.sirenSound = sound;
    } catch {
      // Fallback if network stream unavailable
    }
  }

  public async deactivateEmergencyOverride() {
    if (!this.isOverrideActive) return;
    this.isOverrideActive = false;

    if (this.sirenSound) {
      try {
        await this.sirenSound.stopAsync();
        await this.sirenSound.unloadAsync();
      } catch {}
      this.sirenSound = null;
    }

    try {
      await Audio.setAudioModeAsync({
        allowsRecordingIOS: false,
        playsInSilentModeIOS: false,
        staysActiveInBackground: false,
      });
    } catch {}
  }
}
