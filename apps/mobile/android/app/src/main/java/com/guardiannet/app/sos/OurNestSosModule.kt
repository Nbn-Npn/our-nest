package com.guardiannet.app.sos

import android.content.Context
import android.media.AudioAttributes
import android.media.AudioDeviceInfo
import android.media.AudioFocusRequest
import android.media.AudioManager
import android.os.Build
import com.facebook.react.ReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.uimanager.ViewManager

class OurNestSosModule(private val reactContext: ReactApplicationContext) :
  ReactContextBaseJavaModule(reactContext) {

  private var callFocusRequest: AudioFocusRequest? = null

  override fun getName(): String = "OurNestSos"

  @ReactMethod
  fun startAlarm(
    senderName: String?,
    message: String?,
    lat: String?,
    lng: String?,
    phone: String?,
    emergencyId: String?,
    circleId: String?
  ) {
    SosAlarmService.start(
      context = reactContext.applicationContext,
      senderName = senderName ?: "Family Member",
      message = message ?: "Needs immediate help!",
      lat = lat ?: "",
      lng = lng ?: "",
      phone = phone ?: "",
      emergencyId = emergencyId ?: "",
      circleId = circleId ?: ""
    )
  }

  @ReactMethod
  fun stopAlarm() {
    SosAlarmService.stop(reactContext.applicationContext)
  }

  @ReactMethod
  fun setCallAudioMode(inCall: Boolean, speakerOn: Boolean) {
    try {
      val am = reactContext.applicationContext.getSystemService(Context.AUDIO_SERVICE) as AudioManager
      if (inCall) {
        // Request transient communication audio focus so WebRTC voice stream is routed & audible
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
          val attrs = AudioAttributes.Builder()
            .setUsage(AudioAttributes.USAGE_VOICE_COMMUNICATION)
            .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
            .build()
          val req = AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT)
            .setAudioAttributes(attrs)
            .setOnAudioFocusChangeListener { }
            .build()
          callFocusRequest = req
          am.requestAudioFocus(req)
        } else {
          @Suppress("DEPRECATION")
          am.requestAudioFocus(null, AudioManager.STREAM_VOICE_CALL, AudioManager.AUDIOFOCUS_GAIN_TRANSIENT)
        }

        am.mode = AudioManager.MODE_IN_COMMUNICATION
        am.isMicrophoneMute = false

        // Ensure voice call volume is audible if user accidentally left it at 0
        try {
          val maxVol = am.getStreamMaxVolume(AudioManager.STREAM_VOICE_CALL)
          val curVol = am.getStreamVolume(AudioManager.STREAM_VOICE_CALL)
          if (maxVol > 0 && curVol <= 0) {
            am.setStreamVolume(AudioManager.STREAM_VOICE_CALL, (maxVol * 0.7f).toInt().coerceAtLeast(1), 0)
          }
        } catch (_: Exception) {}

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
          val devices = am.availableCommunicationDevices
          val preferred = if (speakerOn) {
            devices.firstOrNull { it.type == AudioDeviceInfo.TYPE_BUILTIN_SPEAKER }
          } else {
            devices.firstOrNull {
              it.type == AudioDeviceInfo.TYPE_BLUETOOTH_SCO ||
                it.type == AudioDeviceInfo.TYPE_BLE_HEADSET ||
                it.type == AudioDeviceInfo.TYPE_WIRED_HEADSET ||
                it.type == AudioDeviceInfo.TYPE_USB_HEADSET
            } ?: devices.firstOrNull { it.type == AudioDeviceInfo.TYPE_BUILTIN_EARPIECE }
              ?: devices.firstOrNull { it.type == AudioDeviceInfo.TYPE_BUILTIN_SPEAKER }
          }
          val ok = preferred != null && am.setCommunicationDevice(preferred)
          if (!ok) {
            @Suppress("DEPRECATION")
            am.isSpeakerphoneOn = speakerOn
          }
        } else {
          @Suppress("DEPRECATION")
          am.isSpeakerphoneOn = speakerOn
        }
      } else {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
          am.clearCommunicationDevice()
        }
        @Suppress("DEPRECATION")
        am.isSpeakerphoneOn = false
        am.mode = AudioManager.MODE_NORMAL
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
          callFocusRequest?.let { am.abandonAudioFocusRequest(it) }
          callFocusRequest = null
        } else {
          @Suppress("DEPRECATION")
          am.abandonAudioFocus(null)
        }
      }
    } catch (_: Exception) {}
  }
}

class OurNestSosPackage : ReactPackage {
  override fun createNativeModules(reactContext: ReactApplicationContext): List<NativeModule> =
    listOf(OurNestSosModule(reactContext))

  override fun createViewManagers(reactContext: ReactApplicationContext): List<ViewManager<*, *>> =
    emptyList()
}
