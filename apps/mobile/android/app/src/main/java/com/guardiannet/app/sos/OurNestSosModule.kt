package com.guardiannet.app.sos

import android.content.Context
import android.media.AudioDeviceInfo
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
        am.mode = AudioManager.MODE_IN_COMMUNICATION
        am.isMicrophoneMute = false
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
          val targetType = if (speakerOn) {
            AudioDeviceInfo.TYPE_BUILTIN_SPEAKER
          } else {
            AudioDeviceInfo.TYPE_BUILTIN_EARPIECE
          }
          val device = am.availableCommunicationDevices.firstOrNull { it.type == targetType }
          if (device != null) {
            am.setCommunicationDevice(device)
          } else {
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
