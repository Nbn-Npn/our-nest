package com.guardiannet.app.sos

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.media.AudioAttributes
import android.media.AudioManager
import android.media.MediaPlayer
import android.media.RingtoneManager
import android.os.Build
import android.os.IBinder
import android.os.PowerManager
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import androidx.core.app.NotificationCompat

class SosAlarmService : Service() {

  companion object {
    const val CHANNEL_ID = "sos-fullscreen-alarm"
    const val NOTIFICATION_ID = 9911
    const val ACTION_START = "com.guardiannet.app.sos.START_ALARM"
    const val ACTION_STOP = "com.guardiannet.app.sos.STOP_ALARM"

    const val EXTRA_SENDER_NAME = "senderName"
    const val EXTRA_MESSAGE = "message"
    const val EXTRA_LAT = "latitude"
    const val EXTRA_LNG = "longitude"
    const val EXTRA_PHONE = "phone"
    const val EXTRA_EMERGENCY_ID = "emergencyId"
    const val EXTRA_CIRCLE_ID = "circleId"

    @Volatile
    var isRinging: Boolean = false

    fun start(
      context: Context,
      senderName: String,
      message: String,
      lat: String,
      lng: String,
      phone: String,
      emergencyId: String,
      circleId: String
    ) {
      val intent = Intent(context, SosAlarmService::class.java).apply {
        action = ACTION_START
        putExtra(EXTRA_SENDER_NAME, senderName)
        putExtra(EXTRA_MESSAGE, message)
        putExtra(EXTRA_LAT, lat)
        putExtra(EXTRA_LNG, lng)
        putExtra(EXTRA_PHONE, phone)
        putExtra(EXTRA_EMERGENCY_ID, emergencyId)
        putExtra(EXTRA_CIRCLE_ID, circleId)
      }
      try {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
          context.startForegroundService(intent)
        } else {
          context.startService(intent)
        }
      } catch (_: Exception) {}
    }

    fun stop(context: Context) {
      try {
        val intent = Intent(context, SosAlarmService::class.java).apply {
          action = ACTION_STOP
        }
        context.startService(intent)
      } catch (_: Exception) {}
    }
  }

  private var mediaPlayer: MediaPlayer? = null
  private var vibrator: Vibrator? = null
  private var wakeLock: PowerManager.WakeLock? = null
  private var previousAlarmVolume: Int? = null
  private var audioManager: AudioManager? = null

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    if (intent?.action == ACTION_STOP) {
      stopAlarmAndSelf()
      return START_NOT_STICKY
    }

    val senderName = intent?.getStringExtra(EXTRA_SENDER_NAME)?.ifBlank { "Family Member" } ?: "Family Member"
    val message = intent?.getStringExtra(EXTRA_MESSAGE)?.ifBlank { "Needs immediate help!" } ?: "Needs immediate help!"
    val lat = intent?.getStringExtra(EXTRA_LAT) ?: ""
    val lng = intent?.getStringExtra(EXTRA_LNG) ?: ""
    val phone = intent?.getStringExtra(EXTRA_PHONE) ?: ""
    val emergencyId = intent?.getStringExtra(EXTRA_EMERGENCY_ID) ?: ""
    val circleId = intent?.getStringExtra(EXTRA_CIRCLE_ID) ?: ""

    ensureChannel()

    val fullScreenIntent = Intent(this, SosAlarmActivity::class.java).apply {
      addFlags(
        Intent.FLAG_ACTIVITY_NEW_TASK or
          Intent.FLAG_ACTIVITY_CLEAR_TOP or
          Intent.FLAG_ACTIVITY_SINGLE_TOP
      )
      putExtra(EXTRA_SENDER_NAME, senderName)
      putExtra(EXTRA_MESSAGE, message)
      putExtra(EXTRA_LAT, lat)
      putExtra(EXTRA_LNG, lng)
      putExtra(EXTRA_PHONE, phone)
      putExtra(EXTRA_EMERGENCY_ID, emergencyId)
      putExtra(EXTRA_CIRCLE_ID, circleId)
    }

    val fullScreenPendingIntent = PendingIntent.getActivity(
      this,
      9911,
      fullScreenIntent,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    )

    val stopIntent = Intent(this, SosAlarmService::class.java).apply { action = ACTION_STOP }
    val stopPendingIntent = PendingIntent.getService(
      this,
      9912,
      stopIntent,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    )

    val notification: Notification = NotificationCompat.Builder(this, CHANNEL_ID)
      .setSmallIcon(android.R.drawable.ic_dialog_alert)
      .setContentTitle("SOS EMERGENCY — $senderName")
      .setContentText(message)
      .setStyle(NotificationCompat.BigTextStyle().bigText("$senderName triggered SOS!\n$message"))
      .setPriority(NotificationCompat.PRIORITY_MAX)
      .setCategory(NotificationCompat.CATEGORY_ALARM)
      .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
      .setOngoing(true)
      .setAutoCancel(false)
      .setFullScreenIntent(fullScreenPendingIntent, true)
      .setContentIntent(fullScreenPendingIntent)
      .addAction(android.R.drawable.ic_menu_close_clear_cancel, "SILENCE ALARM", stopPendingIntent)
      .build()

    startForeground(NOTIFICATION_ID, notification)
    acquireWakeLock()
    startLoudAlarm()
    startVibration()
    isRinging = true

    try {
      startActivity(fullScreenIntent)
    } catch (_: Exception) {}

    return START_STICKY
  }

  private fun ensureChannel() {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
      val existing = nm.getNotificationChannel(CHANNEL_ID)
      if (existing == null) {
        val channel = NotificationChannel(
          CHANNEL_ID,
          "SOS Full-Screen Alarm",
          NotificationManager.IMPORTANCE_HIGH
        ).apply {
          description = "Loud full-screen alarm when a Nest member triggers SOS"
          setBypassDnd(true)
          enableVibration(true)
          lockscreenVisibility = Notification.VISIBILITY_PUBLIC
          // Service plays looped alarm directly on STREAM_ALARM so keep channel sound silent
          setSound(null, null)
        }
        nm.createNotificationChannel(channel)
      }
    }
  }

  @Suppress("DEPRECATION")
  private fun acquireWakeLock() {
    try {
      if (wakeLock?.isHeld == true) return
      val pm = getSystemService(Context.POWER_SERVICE) as PowerManager
      wakeLock = pm.newWakeLock(
        PowerManager.SCREEN_BRIGHT_WAKE_LOCK or
          PowerManager.ACQUIRE_CAUSES_WAKEUP or
          PowerManager.ON_AFTER_RELEASE,
        "OurNest:SosAlarmWakeLock"
      ).apply {
        acquire(3 * 60 * 1000L) // Max 3 min safety timeout
      }
    } catch (_: Exception) {}
  }

  private fun startLoudAlarm() {
    try {
      val am = getSystemService(Context.AUDIO_SERVICE) as AudioManager
      audioManager = am
      if (previousAlarmVolume == null) {
        previousAlarmVolume = am.getStreamVolume(AudioManager.STREAM_ALARM)
      }
      val maxVol = am.getStreamMaxVolume(AudioManager.STREAM_ALARM)
      am.setStreamVolume(AudioManager.STREAM_ALARM, maxVol, 0)
    } catch (_: Exception) {}

    if (mediaPlayer?.isPlaying == true) return

    try {
      mediaPlayer?.release()
      val alarmUri =
        RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM)
          ?: RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE)
          ?: RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION)

      mediaPlayer = MediaPlayer().apply {
        setAudioAttributes(
          AudioAttributes.Builder()
            .setUsage(AudioAttributes.USAGE_ALARM)
            .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
            .build()
        )
        setDataSource(this@SosAlarmService, alarmUri)
        isLooping = true
        setVolume(1.0f, 1.0f)
        prepare()
        start()
      }
    } catch (_: Exception) {}
  }

  private fun startVibration() {
    try {
      vibrator = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
        val vm = getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as VibratorManager
        vm.defaultVibrator
      } else {
        @Suppress("DEPRECATION")
        getSystemService(Context.VIBRATOR_SERVICE) as Vibrator
      }
      val pattern = longArrayOf(0, 700, 220, 700, 220, 1000)
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
        vibrator?.vibrate(VibrationEffect.createWaveform(pattern, 0))
      } else {
        @Suppress("DEPRECATION")
        vibrator?.vibrate(pattern, 0)
      }
    } catch (_: Exception) {}
  }

  private fun stopAlarmAndSelf() {
    isRinging = false
    try {
      mediaPlayer?.stop()
    } catch (_: Exception) {}
    try {
      mediaPlayer?.release()
    } catch (_: Exception) {}
    mediaPlayer = null

    try {
      vibrator?.cancel()
    } catch (_: Exception) {}
    vibrator = null

    try {
      previousAlarmVolume?.let { prev ->
        audioManager?.setStreamVolume(AudioManager.STREAM_ALARM, prev, 0)
      }
      previousAlarmVolume = null
    } catch (_: Exception) {}

    try {
      if (wakeLock?.isHeld == true) wakeLock?.release()
    } catch (_: Exception) {}
    wakeLock = null

    try {
      stopForeground(STOP_FOREGROUND_REMOVE)
    } catch (_: Exception) {
      @Suppress("DEPRECATION")
      stopForeground(true)
    }
    stopSelf()
  }

  override fun onDestroy() {
    stopAlarmAndSelf()
    super.onDestroy()
  }
}
