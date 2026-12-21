package com.guardiannet.app.blocker

import android.app.Activity
import android.content.Intent
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.os.Bundle
import android.util.TypedValue
import android.view.Gravity
import android.view.ViewGroup
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView
import com.guardiannet.app.MainActivity

class BlockedAppActivity : Activity() {

  private fun dp(value: Int): Int {
    return TypedValue.applyDimension(
      TypedValue.COMPLEX_UNIT_DIP,
      value.toFloat(),
      resources.displayMetrics
    ).toInt()
  }

  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)

    val appName = intent?.getStringExtra("app_name") ?: "This app"
    val reason = intent?.getStringExtra("reason") ?: "Paused by parent"
    val kidName = intent?.getStringExtra("kid_name") ?: ""

    val root = LinearLayout(this).apply {
      orientation = LinearLayout.VERTICAL
      gravity = Gravity.CENTER
      setBackgroundColor(Color.parseColor("#F5F7FC"))
      setPadding(dp(24), dp(24), dp(24), dp(24))
    }

    val card = LinearLayout(this).apply {
      orientation = LinearLayout.VERTICAL
      gravity = Gravity.CENTER_HORIZONTAL
      setPadding(dp(24), dp(28), dp(24), dp(24))
      background = GradientDrawable().apply {
        setColor(Color.WHITE)
        cornerRadius = dp(24).toFloat()
        setStroke(dp(1), Color.parseColor("#E2E8F0"))
      }
      layoutParams = LinearLayout.LayoutParams(
        ViewGroup.LayoutParams.MATCH_PARENT,
        ViewGroup.LayoutParams.WRAP_CONTENT
      )
    }

    val badge = TextView(this).apply {
      text = "PAUSED"
      setTextColor(Color.parseColor("#DC2626"))
      setTextSize(TypedValue.COMPLEX_UNIT_SP, 12f)
      typeface = Typeface.DEFAULT_BOLD
      setPadding(dp(14), dp(6), dp(14), dp(6))
      background = GradientDrawable().apply {
        setColor(Color.parseColor("#FEE2E2"))
        cornerRadius = dp(999).toFloat()
      }
    }

    val title = TextView(this).apply {
      text = "App Paused by OUR NEST"
      setTextColor(Color.parseColor("#17203A"))
      setTextSize(TypedValue.COMPLEX_UNIT_SP, 21f)
      typeface = Typeface.DEFAULT_BOLD
      gravity = Gravity.CENTER
      layoutParams = LinearLayout.LayoutParams(
        ViewGroup.LayoutParams.WRAP_CONTENT,
        ViewGroup.LayoutParams.WRAP_CONTENT
      ).apply { topMargin = dp(16) }
    }

    val appText = TextView(this).apply {
      text = if (kidName.isNotBlank()) "$appName · $kidName" else appName
      setTextColor(Color.parseColor("#2F5FD0"))
      setTextSize(TypedValue.COMPLEX_UNIT_SP, 16f)
      typeface = Typeface.DEFAULT_BOLD
      gravity = Gravity.CENTER
      layoutParams = LinearLayout.LayoutParams(
        ViewGroup.LayoutParams.WRAP_CONTENT,
        ViewGroup.LayoutParams.WRAP_CONTENT
      ).apply { topMargin = dp(8) }
    }

    val reasonText = TextView(this).apply {
      text = reason
      setTextColor(Color.parseColor("#475569"))
      setTextSize(TypedValue.COMPLEX_UNIT_SP, 14f)
      gravity = Gravity.CENTER
      layoutParams = LinearLayout.LayoutParams(
        ViewGroup.LayoutParams.WRAP_CONTENT,
        ViewGroup.LayoutParams.WRAP_CONTENT
      ).apply { topMargin = dp(6) }
    }

    val hintText = TextView(this).apply {
      text = "You can still use phone calls, emergency SOS, and family chat in OUR NEST."
      setTextColor(Color.parseColor("#64748B"))
      setTextSize(TypedValue.COMPLEX_UNIT_SP, 13f)
      gravity = Gravity.CENTER
      layoutParams = LinearLayout.LayoutParams(
        ViewGroup.LayoutParams.MATCH_PARENT,
        ViewGroup.LayoutParams.WRAP_CONTENT
      ).apply { topMargin = dp(14) }
    }

    val openNestBtn = Button(this).apply {
      text = "Open OUR NEST"
      isAllCaps = false
      setTextColor(Color.WHITE)
      setTextSize(TypedValue.COMPLEX_UNIT_SP, 15f)
      typeface = Typeface.DEFAULT_BOLD
      background = GradientDrawable().apply {
        setColor(Color.parseColor("#2F5FD0"))
        cornerRadius = dp(14).toFloat()
      }
      layoutParams = LinearLayout.LayoutParams(
        ViewGroup.LayoutParams.MATCH_PARENT,
        dp(48)
      ).apply { topMargin = dp(22) }
      setOnClickListener {
        val launch = Intent(this@BlockedAppActivity, MainActivity::class.java).apply {
          addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP)
        }
        startActivity(launch)
        finish()
      }
    }

    val homeBtn = Button(this).apply {
      text = "Go Home"
      isAllCaps = false
      setTextColor(Color.parseColor("#17203A"))
      setTextSize(TypedValue.COMPLEX_UNIT_SP, 15f)
      typeface = Typeface.DEFAULT_BOLD
      background = GradientDrawable().apply {
        setColor(Color.parseColor("#E2E8F0"))
        cornerRadius = dp(14).toFloat()
      }
      layoutParams = LinearLayout.LayoutParams(
        ViewGroup.LayoutParams.MATCH_PARENT,
        dp(48)
      ).apply { topMargin = dp(10) }
      setOnClickListener {
        goHomeAndFinish()
      }
    }

    card.addView(badge)
    card.addView(title)
    card.addView(appText)
    card.addView(reasonText)
    card.addView(hintText)
    card.addView(openNestBtn)
    card.addView(homeBtn)
    root.addView(card)

    setContentView(root)
  }

  private fun goHomeAndFinish() {
    val home = Intent(Intent.ACTION_MAIN).apply {
      addCategory(Intent.CATEGORY_HOME)
      addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    }
    startActivity(home)
    finish()
  }

  @Deprecated("Deprecated in Java")
  override fun onBackPressed() {
    goHomeAndFinish()
  }
}
