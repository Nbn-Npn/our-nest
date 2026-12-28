package com.guardiannet.app.sos

import android.app.Activity
import android.app.KeyguardManager
import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.view.Gravity
import android.view.WindowManager
import android.widget.LinearLayout
import android.widget.TextView
import com.guardiannet.app.MainActivity

class SosAlarmActivity : Activity() {

  private lateinit var senderText: TextView
  private lateinit var messageText: TextView
  private lateinit var coordsText: TextView
  private var currentPhone: String = ""

  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)

    // Turn on screen and display directly over lock screen
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
      setShowWhenLocked(true)
      setTurnScreenOn(true)
    }
    @Suppress("DEPRECATION")
    window.addFlags(
      WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED or
        WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON or
        WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON or
        WindowManager.LayoutParams.FLAG_ALLOW_LOCK_WHILE_SCREEN_ON
    )

    buildUi()
    applyIntentData(intent)
  }

  override fun onNewIntent(intent: Intent?) {
    super.onNewIntent(intent)
    setIntent(intent)
    applyIntentData(intent)
  }

  private fun dp(v: Int): Int = (v * resources.displayMetrics.density).toInt()

  private fun roundedBg(colorHex: String, radiusDp: Int, strokeHex: String? = null, strokeDp: Int = 0): GradientDrawable {
    return GradientDrawable().apply {
      setColor(Color.parseColor(colorHex))
      cornerRadius = dp(radiusDp).toFloat()
      if (strokeHex != null && strokeDp > 0) {
        setStroke(dp(strokeDp), Color.parseColor(strokeHex))
      }
    }
  }

  private fun buildUi() {
    val root = LinearLayout(this).apply {
      orientation = LinearLayout.VERTICAL
      gravity = Gravity.CENTER_HORIZONTAL
      setBackgroundColor(Color.parseColor("#7F1D1D"))
      setPadding(dp(24), dp(54), dp(24), dp(42))
    }

    val badge = TextView(this).apply {
      text = "SOS EMERGENCY"
      textSize = 14f
      setTextColor(Color.parseColor("#7F1D1D"))
      typeface = Typeface.DEFAULT_BOLD
      letterSpacing = 0.14f
      gravity = Gravity.CENTER
      background = roundedBg("#FFFFFF", 20)
      setPadding(dp(18), dp(8), dp(18), dp(8))
    }
    root.addView(badge)

    val sirenCircle = TextView(this).apply {
      text = "!"
      textSize = 68f
      setTextColor(Color.WHITE)
      typeface = Typeface.DEFAULT_BOLD
      gravity = Gravity.CENTER
      background = roundedBg("#DC2626", 60, "#FCA5A5", 4)
      val lp = LinearLayout.LayoutParams(dp(116), dp(116)).apply {
        topMargin = dp(28)
        bottomMargin = dp(24)
      }
      layoutParams = lp
    }
    root.addView(sirenCircle)

    senderText = TextView(this).apply {
      text = "Family Member needs help!"
      textSize = 28f
      setTextColor(Color.WHITE)
      typeface = Typeface.DEFAULT_BOLD
      gravity = Gravity.CENTER
    }
    root.addView(senderText)

    val msgBox = LinearLayout(this).apply {
      orientation = LinearLayout.VERTICAL
      gravity = Gravity.CENTER
      background = roundedBg("#450A0A", 20, "#F87171", 2)
      setPadding(dp(20), dp(18), dp(20), dp(18))
      val lp = LinearLayout.LayoutParams(
        LinearLayout.LayoutParams.MATCH_PARENT,
        LinearLayout.LayoutParams.WRAP_CONTENT
      ).apply {
        topMargin = dp(22)
      }
      layoutParams = lp
    }

    val msgLabel = TextView(this).apply {
      text = "SOS MESSAGE"
      textSize = 11f
      setTextColor(Color.parseColor("#FCA5A5"))
      typeface = Typeface.DEFAULT_BOLD
      letterSpacing = 0.12f
      gravity = Gravity.CENTER
    }
    msgBox.addView(msgLabel)

    messageText = TextView(this).apply {
      text = "Needs immediate assistance!"
      textSize = 20f
      setTextColor(Color.WHITE)
      typeface = Typeface.DEFAULT_BOLD
      gravity = Gravity.CENTER
      setPadding(0, dp(8), 0, dp(6))
    }
    msgBox.addView(messageText)

    coordsText = TextView(this).apply {
      text = ""
      textSize = 13f
      setTextColor(Color.parseColor("#FECACA"))
      gravity = Gravity.CENTER
    }
    msgBox.addView(coordsText)
    root.addView(msgBox)

    // Spacer
    root.addView(
      android.view.View(this).apply {
        layoutParams = LinearLayout.LayoutParams(
          LinearLayout.LayoutParams.MATCH_PARENT,
          0,
          1f
        )
      }
    )

    val openBtn = TextView(this).apply {
      text = "OPEN LIVE MAP & RESPOND"
      textSize = 16f
      setTextColor(Color.parseColor("#7F1D1D"))
      typeface = Typeface.DEFAULT_BOLD
      gravity = Gravity.CENTER
      background = roundedBg("#FFFFFF", 16)
      setPadding(dp(16), dp(16), dp(16), dp(16))
      val lp = LinearLayout.LayoutParams(
        LinearLayout.LayoutParams.MATCH_PARENT,
        LinearLayout.LayoutParams.WRAP_CONTENT
      ).apply { bottomMargin = dp(12) }
      layoutParams = lp
      setOnClickListener {
        SosAlarmService.stop(this@SosAlarmActivity)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
          val km = getSystemService(Context.KEYGUARD_SERVICE) as KeyguardManager
          km.requestDismissKeyguard(this@SosAlarmActivity, null)
        }
        val mainIntent = Intent(this@SosAlarmActivity, MainActivity::class.java).apply {
          addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP)
          data = Uri.parse("ournest://sos")
        }
        startActivity(mainIntent)
        finish()
      }
    }
    root.addView(openBtn)

    val callBtn = TextView(this).apply {
      text = "CALL EMERGENCY CONTACT"
      textSize = 15f
      setTextColor(Color.WHITE)
      typeface = Typeface.DEFAULT_BOLD
      gravity = Gravity.CENTER
      background = roundedBg("#DC2626", 16, "#FCA5A5", 2)
      setPadding(dp(16), dp(15), dp(16), dp(15))
      val lp = LinearLayout.LayoutParams(
        LinearLayout.LayoutParams.MATCH_PARENT,
        LinearLayout.LayoutParams.WRAP_CONTENT
      ).apply { bottomMargin = dp(12) }
      layoutParams = lp
      setOnClickListener {
        SosAlarmService.stop(this@SosAlarmActivity)
        val dialTarget = if (currentPhone.isNotBlank()) currentPhone else "911"
        try {
          startActivity(Intent(Intent.ACTION_DIAL, Uri.parse("tel:$dialTarget")).apply {
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
          })
        } catch (_: Exception) {}
        finish()
      }
    }
    root.addView(callBtn)

    val silenceBtn = TextView(this).apply {
      text = "SILENCE ALARM"
      textSize = 14.5f
      setTextColor(Color.parseColor("#FECACA"))
      typeface = Typeface.DEFAULT_BOLD
      gravity = Gravity.CENTER
      background = roundedBg("#450A0A", 16, "#991B1B", 2)
      setPadding(dp(16), dp(14), dp(16), dp(14))
      layoutParams = LinearLayout.LayoutParams(
        LinearLayout.LayoutParams.MATCH_PARENT,
        LinearLayout.LayoutParams.WRAP_CONTENT
      )
      setOnClickListener {
        SosAlarmService.stop(this@SosAlarmActivity)
        finish()
      }
    }
    root.addView(silenceBtn)

    setContentView(root)
  }

  private fun applyIntentData(intent: Intent?) {
    if (intent == null) return
    val name = intent.getStringExtra(SosAlarmService.EXTRA_SENDER_NAME)?.ifBlank { "Family Member" } ?: "Family Member"
    val msg = intent.getStringExtra(SosAlarmService.EXTRA_MESSAGE)?.ifBlank { "Needs immediate help!" } ?: "Needs immediate help!"
    val lat = intent.getStringExtra(SosAlarmService.EXTRA_LAT) ?: ""
    val lng = intent.getStringExtra(SosAlarmService.EXTRA_LNG) ?: ""
    currentPhone = intent.getStringExtra(SosAlarmService.EXTRA_PHONE) ?: ""

    senderText.text = "$name needs help!"
    messageText.text = msg
    coordsText.text = if (lat.isNotBlank() && lng.isNotBlank()) {
      "GPS: $lat, $lng"
    } else {
      "Live location active inside OUR NEST"
    }
  }
}
