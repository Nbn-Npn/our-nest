package com.guardiannet.app.widgets

import android.appwidget.AppWidgetManager
import android.content.ComponentName
import android.os.Build
import com.facebook.react.ReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.uimanager.ViewManager

class OurNestWidgetModule(private val reactContext: ReactApplicationContext) :
  ReactContextBaseJavaModule(reactContext) {

  override fun getName(): String = "OurNestWidgetBridge"

  @ReactMethod
  fun updateWidgetData(json: String) {
    try {
      WidgetStorage.savePayload(reactContext, json)
      val manager = AppWidgetManager.getInstance(reactContext)

      val safetyIds = manager.getAppWidgetIds(ComponentName(reactContext, SafetySosWidgetProvider::class.java))
      for (id in safetyIds) SafetySosWidgetProvider.updateWidget(reactContext, manager, id)

      val taskIds = manager.getAppWidgetIds(ComponentName(reactContext, TasksWidgetProvider::class.java))
      for (id in taskIds) TasksWidgetProvider.updateWidget(reactContext, manager, id)

      val listIds = manager.getAppWidgetIds(ComponentName(reactContext, ListsWidgetProvider::class.java))
      for (id in listIds) ListsWidgetProvider.updateWidget(reactContext, manager, id)
    } catch (_: Exception) {}
  }

  @ReactMethod
  fun requestPinWidget(widgetType: String, promise: Promise) {
    try {
      if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
        promise.resolve(false)
        return
      }
      val manager = AppWidgetManager.getInstance(reactContext)
      if (!manager.isRequestPinAppWidgetSupported) {
        promise.resolve(false)
        return
      }
      val clazz = when (widgetType) {
        "tasks" -> TasksWidgetProvider::class.java
        "lists" -> ListsWidgetProvider::class.java
        else -> SafetySosWidgetProvider::class.java
      }
      val provider = ComponentName(reactContext, clazz)
      val ok = manager.requestPinAppWidget(provider, null, null)
      promise.resolve(ok)
    } catch (e: Exception) {
      promise.reject("WIDGET_PIN_ERROR", e.message, e)
    }
  }
}

class OurNestWidgetPackage : ReactPackage {
  override fun createNativeModules(reactContext: ReactApplicationContext): List<NativeModule> =
    listOf(OurNestWidgetModule(reactContext))

  override fun createViewManagers(reactContext: ReactApplicationContext): List<ViewManager<*, *>> =
    emptyList()
}
