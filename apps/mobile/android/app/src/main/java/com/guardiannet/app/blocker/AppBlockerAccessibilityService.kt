package com.guardiannet.app.blocker

import android.accessibilityservice.AccessibilityService
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Handler
import android.os.Looper
import android.view.accessibility.AccessibilityEvent

class AppBlockerAccessibilityService : AccessibilityService() {

  private val mainHandler = Handler(Looper.getMainLooper())
  private var lastBlockedPkg: String = ""
  private var lastBlockedAtMs: Long = 0L
  private var cachedLauncherPackages: Set<String> = emptySet()
  private var launcherCacheAtMs: Long = 0L

  private val alwaysAllowedPackages = setOf(
    "android",
    "com.android.systemui",
    "com.android.settings",
    "com.android.dialer",
    "com.google.android.dialer",
    "com.samsung.android.dialer",
    "com.android.incallui",
    "com.android.phone",
    "com.android.server.telecom",
    "com.google.android.permissioncontroller",
    "com.android.permissioncontroller",
  )

  private fun getDefaultLauncherPackages(): Set<String> {
    val now = System.currentTimeMillis()
    if (cachedLauncherPackages.isNotEmpty() && now - launcherCacheAtMs < 60_000L) {
      return cachedLauncherPackages
    }
    return try {
      val homeIntent = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME)
      val resolveInfos = packageManager.queryIntentActivities(homeIntent, PackageManager.MATCH_DEFAULT_ONLY)
      val pkgs = resolveInfos.mapNotNull { it.activityInfo?.packageName }.toSet()
      cachedLauncherPackages = pkgs
      launcherCacheAtMs = now
      pkgs
    } catch (_: Exception) {
      cachedLauncherPackages
    }
  }

  override fun onAccessibilityEvent(event: AccessibilityEvent?) {
    if (event == null || event.eventType != AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED) return
    val pkg = event.packageName?.toString()?.trim() ?: return
    if (pkg.isEmpty()) return

    // Never block OUR NEST, system UI, settings, emergency dialer, or home launcher.
    if (pkg == packageName || alwaysAllowedPackages.contains(pkg) || getDefaultLauncherPackages().contains(pkg)) {
      return
    }

    val policy = AppBlockerPolicyStore.loadPolicy(this)
    if (!policy.enforcementEnabled || policy.apps.isEmpty()) return

    val rule = policy.apps.firstOrNull { it.packageName.equals(pkg, ignoreCase = true) } ?: return

    var blockReason: String? = null
    if (!rule.isAllowed) {
      blockReason = "Blocked by parent"
    } else if (
      policy.bedtimeLockEnabled &&
      AppBlockerPolicyStore.isInBedtimeWindow(policy.bedtimeStartMinutes, policy.bedtimeEndMinutes)
    ) {
      blockReason = "Bedtime lock active"
    } else if (
      (rule.dailyLimitMinutes > 0 || policy.dailyScreenLimitMinutes > 0) &&
      AppBlockerPolicyStore.hasUsageStatsPermission(this)
    ) {
      val managedPkgs = policy.apps.map { it.packageName }.toSet()
      val usageMap = AppBlockerPolicyStore.getTodayUsageMinutes(this, managedPkgs)
      val appUsed = usageMap[rule.packageName] ?: 0
      val totalUsed = usageMap.values.sum()
      if (rule.dailyLimitMinutes > 0 && appUsed >= rule.dailyLimitMinutes) {
        blockReason = "Daily limit (${rule.dailyLimitMinutes}m) reached"
      } else if (policy.dailyScreenLimitMinutes > 0 && totalUsed >= policy.dailyScreenLimitMinutes) {
        blockReason = "Daily screen time cap (${policy.dailyScreenLimitMinutes}m) reached"
      }
    }

    if (blockReason == null) return

    val now = System.currentTimeMillis()
    if (pkg == lastBlockedPkg && now - lastBlockedAtMs < 1500L) {
      return
    }
    lastBlockedPkg = pkg
    lastBlockedAtMs = now

    performGlobalAction(GLOBAL_ACTION_HOME)
    val finalReason = blockReason
    mainHandler.postDelayed({
      try {
        val intent = Intent(this, BlockedAppActivity::class.java).apply {
          addFlags(
            Intent.FLAG_ACTIVITY_NEW_TASK or
              Intent.FLAG_ACTIVITY_CLEAR_TOP or
              Intent.FLAG_ACTIVITY_SINGLE_TOP
          )
          putExtra("app_name", rule.name)
          putExtra("reason", finalReason)
          putExtra("kid_name", policy.kidName)
        }
        startActivity(intent)
      } catch (_: Exception) {}
    }, 120L)
  }

  override fun onInterrupt() {
    // No persistent resources to interrupt.
  }
}
