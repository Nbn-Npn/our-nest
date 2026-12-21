package com.guardiannet.app.blocker

import android.app.AppOpsManager
import android.app.usage.UsageStatsManager
import android.content.Context
import android.os.Build
import android.os.Process
import org.json.JSONArray
import org.json.JSONObject
import java.util.Calendar

data class BlockedAppRule(
  val packageName: String,
  val name: String,
  val isAllowed: Boolean,
  val dailyLimitMinutes: Int,
)

data class AppBlockerPolicy(
  val enforcementEnabled: Boolean = false,
  val kidName: String = "",
  val dailyScreenLimitMinutes: Int = 0,
  val bedtimeLockEnabled: Boolean = false,
  val bedtimeStartMinutes: Int = 21 * 60 + 30, // 9:30 PM
  val bedtimeEndMinutes: Int = 6 * 60 + 30,   // 6:30 AM
  val apps: List<BlockedAppRule> = emptyList(),
)

object AppBlockerPolicyStore {
  private const val PREFS_NAME = "our_nest_app_blocker"
  private const val KEY_POLICY_JSON = "policy_json"

  @Volatile
  private var cachedRawJson: String? = null

  @Volatile
  private var cachedPolicy: AppBlockerPolicy? = null

  fun savePolicy(context: Context, json: String) {
    val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
    prefs.edit().putString(KEY_POLICY_JSON, json).apply()
    cachedRawJson = json
    cachedPolicy = parsePolicy(json)
  }

  fun loadPolicy(context: Context): AppBlockerPolicy {
    val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
    val raw = prefs.getString(KEY_POLICY_JSON, null) ?: return AppBlockerPolicy()
    if (raw == cachedRawJson && cachedPolicy != null) {
      return cachedPolicy!!
    }
    val parsed = parsePolicy(raw)
    cachedRawJson = raw
    cachedPolicy = parsed
    return parsed
  }

  private fun parsePolicy(raw: String): AppBlockerPolicy {
    return try {
      val obj = JSONObject(raw)
      val appsList = mutableListOf<BlockedAppRule>()
      val arr = obj.optJSONArray("apps") ?: JSONArray()
      for (i in 0 until arr.length()) {
        val item = arr.optJSONObject(i) ?: continue
        val pkg = item.optString("packageName", "").trim()
        if (pkg.isEmpty()) continue
        appsList.add(
          BlockedAppRule(
            packageName = pkg,
            name = item.optString("name", pkg).ifBlank { pkg },
            isAllowed = item.optBoolean("isAllowed", true),
            dailyLimitMinutes = item.optInt("dailyLimitMinutes", 0).coerceAtLeast(0),
          )
        )
      }
      AppBlockerPolicy(
        enforcementEnabled = obj.optBoolean("enforcementEnabled", false),
        kidName = obj.optString("kidName", ""),
        dailyScreenLimitMinutes = obj.optInt("dailyScreenLimitMinutes", 0).coerceAtLeast(0),
        bedtimeLockEnabled = obj.optBoolean("bedtimeLockEnabled", false),
        bedtimeStartMinutes = obj.optInt("bedtimeStartMinutes", 21 * 60 + 30).coerceIn(0, 1439),
        bedtimeEndMinutes = obj.optInt("bedtimeEndMinutes", 6 * 60 + 30).coerceIn(0, 1439),
        apps = appsList,
      )
    } catch (_: Exception) {
      AppBlockerPolicy()
    }
  }

  fun isInBedtimeWindow(startMinutes: Int, endMinutes: Int): Boolean {
    val cal = Calendar.getInstance()
    val nowMinutes = cal.get(Calendar.HOUR_OF_DAY) * 60 + cal.get(Calendar.MINUTE)
    return if (startMinutes == endMinutes) {
      false
    } else if (startMinutes > endMinutes) {
      // Overnight window, e.g. 21:30 -> 06:30
      nowMinutes >= startMinutes || nowMinutes < endMinutes
    } else {
      nowMinutes in startMinutes until endMinutes
    }
  }

  fun hasUsageStatsPermission(context: Context): Boolean {
    return try {
      val appOps = context.getSystemService(Context.APP_OPS_SERVICE) as AppOpsManager
      val mode = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
        appOps.unsafeCheckOpNoThrow(
          AppOpsManager.OPSTR_GET_USAGE_STATS,
          Process.myUid(),
          context.packageName
        )
      } else {
        @Suppress("DEPRECATION")
        appOps.checkOpNoThrow(
          AppOpsManager.OPSTR_GET_USAGE_STATS,
          Process.myUid(),
          context.packageName
        )
      }
      mode == AppOpsManager.MODE_ALLOWED
    } catch (_: Exception) {
      false
    }
  }

  fun getTodayUsageMinutes(context: Context, packageFilter: Set<String>? = null): Map<String, Int> {
    if (!hasUsageStatsPermission(context)) return emptyMap()
    return try {
      val usm = context.getSystemService(Context.USAGE_STATS_SERVICE) as UsageStatsManager
      val cal = Calendar.getInstance().apply {
        set(Calendar.HOUR_OF_DAY, 0)
        set(Calendar.MINUTE, 0)
        set(Calendar.SECOND, 0)
        set(Calendar.MILLISECOND, 0)
      }
      val startOfDay = cal.timeInMillis
      val now = System.currentTimeMillis()
      val aggregated = usm.queryAndAggregateUsageStats(startOfDay, now) ?: return emptyMap()
      val result = mutableMapOf<String, Int>()
      for ((pkg, stats) in aggregated) {
        if (packageFilter != null && !packageFilter.contains(pkg)) continue
        if (stats.lastTimeUsed < startOfDay) continue
        val minutes = (stats.totalTimeInForeground / 60_000L).toInt().coerceAtLeast(0)
        if (minutes > 0 || (packageFilter != null && packageFilter.contains(pkg))) {
          result[pkg] = minutes
        }
      }
      result
    } catch (_: Exception) {
      emptyMap()
    }
  }
}
