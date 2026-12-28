package com.guardiannet.app.sos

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
}

class OurNestSosPackage : ReactPackage {
  override fun createNativeModules(reactContext: ReactApplicationContext): List<NativeModule> =
    listOf(OurNestSosModule(reactContext))

  override fun createViewManagers(reactContext: ReactApplicationContext): List<ViewManager<*, *>> =
    emptyList()
}
