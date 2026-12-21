package com.guardiannet.app.blocker

import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.provider.Settings
import com.facebook.react.ReactPackage
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.uimanager.ViewManager
import org.json.JSONArray
import org.json.JSONObject

class OurNestAppBlockerModule(private val reactContext: ReactApplicationContext) :
  ReactContextBaseJavaModule(reactContext) {

  override fun getName(): String = "OurNestAppBlocker"

  private fun isAccessibilityServiceEnabled(): Boolean {
    return try {
      val enabledServices = Settings.Secure.getString(
        reactContext.contentResolver,
        Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES
      ) ?: return false
      val pkg = reactContext.packageName
      val fullName = "$pkg/${AppBlockerAccessibilityService::class.java.name}"
      val shortName = "$pkg/.blocker.AppBlockerAccessibilityService"
      enabledServices.split(':').any {
        it.equals(fullName, ignoreCase = true) || it.equals(shortName, ignoreCase = true)
      }
    } catch (_: Exception) {
      false
    }
  }

  @ReactMethod
  fun getPermissionsStatus(promise: Promise) {
    try {
      val map = Arguments.createMap().apply {
        putBoolean("accessibilityEnabled", isAccessibilityServiceEnabled())
        putBoolean("usageStatsEnabled", AppBlockerPolicyStore.hasUsageStatsPermission(reactContext))
        putBoolean(
          "overlayEnabled",
          if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) Settings.canDrawOverlays(reactContext) else true
        )
      }
      promise.resolve(map)
    } catch (e: Exception) {
      promise.reject("APP_BLOCKER_PERM_ERROR", e.message, e)
    }
  }

  @ReactMethod
  fun openAccessibilitySettings() {
    try {
      val intent = Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS).apply {
        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      }
      reactContext.startActivity(intent)
    } catch (_: Exception) {}
  }

  @ReactMethod
  fun openUsageAccessSettings() {
    try {
      val intent = Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS).apply {
        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      }
      reactContext.startActivity(intent)
    } catch (_: Exception) {}
  }

  @ReactMethod
  fun openOverlaySettings() {
    try {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
        val intent = Intent(
          Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
          Uri.parse("package:${reactContext.packageName}")
        ).apply {
          addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        reactContext.startActivity(intent)
      }
    } catch (_: Exception) {}
  }

  @ReactMethod
  fun syncPolicy(policyJson: String, promise: Promise) {
    try {
      AppBlockerPolicyStore.savePolicy(reactContext, policyJson)
      promise.resolve(true)
    } catch (e: Exception) {
      promise.reject("APP_BLOCKER_SYNC_ERROR", e.message, e)
    }
  }

  @ReactMethod
  fun getTodayUsageStats(packageNamesJson: String, promise: Promise) {
    try {
      val arr = JSONArray(packageNamesJson)
      val pkgSet = mutableSetOf<String>()
      for (i in 0 until arr.length()) {
        val p = arr.optString(i, "").trim()
        if (p.isNotEmpty()) pkgSet.add(p)
      }
      val usage = AppBlockerPolicyStore.getTodayUsageMinutes(
        reactContext,
        if (pkgSet.isEmpty()) null else pkgSet
      )
      val out = JSONObject()
      for ((pkg, mins) in usage) {
        out.put(pkg, mins)
      }
      promise.resolve(out.toString())
    } catch (e: Exception) {
      promise.reject("APP_BLOCKER_USAGE_ERROR", e.message, e)
    }
  }

  @ReactMethod
  fun getInstalledUserApps(promise: Promise) {
    try {
      val pm = reactContext.packageManager
      val intent = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER)
      val resolveInfos = pm.queryIntentActivities(intent, PackageManager.MATCH_ALL)
      val seen = mutableSetOf<String>()
      val list = mutableListOf<Pair<String, String>>()
      for (ri in resolveInfos) {
        val pkg = ri.activityInfo?.packageName ?: continue
        if (pkg == reactContext.packageName || !seen.add(pkg)) continue
        val label = ri.loadLabel(pm)?.toString()?.trim().orEmpty().ifEmpty { pkg }
        list.add(label to pkg)
      }
      list.sortBy { it.first.lowercase() }
      val arr = JSONArray()
      for ((name, pkg) in list) {
        val obj = JSONObject()
        obj.put("name", name)
        obj.put("packageName", pkg)
        arr.put(obj)
      }
      promise.resolve(arr.toString())
    } catch (e: Exception) {
      promise.reject("APP_BLOCKER_APPS_ERROR", e.message, e)
    }
  }
}

class OurNestAppBlockerPackage : ReactPackage {
  override fun createNativeModules(reactContext: ReactApplicationContext): List<NativeModule> =
    listOf(OurNestAppBlockerModule(reactContext))

  override fun createViewManagers(reactContext: ReactApplicationContext): List<ViewManager<*, *>> =
    emptyList()
}
