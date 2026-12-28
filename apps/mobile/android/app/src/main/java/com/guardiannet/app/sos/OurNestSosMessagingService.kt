package com.guardiannet.app.sos

import com.google.firebase.messaging.RemoteMessage
import expo.modules.notifications.service.ExpoFirebaseMessagingService

class OurNestSosMessagingService : ExpoFirebaseMessagingService() {

  override fun onMessageReceived(remoteMessage: RemoteMessage) {
    val data = remoteMessage.data
    val type = data["type"]?.uppercase() ?: ""

    when (type) {
      "SOS" -> {
        val senderName = data["senderName"] ?: "Family Member"
        val message = data["message"] ?: "Triggered an Emergency SOS! Please respond immediately."
        val lat = data["latitude"] ?: ""
        val lng = data["longitude"] ?: ""
        val phone = data["phone"] ?: ""
        val emergencyId = data["emergencyId"] ?: ""
        val circleId = data["circleId"] ?: ""

        SosAlarmService.start(
          context = applicationContext,
          senderName = senderName,
          message = message,
          lat = lat,
          lng = lng,
          phone = phone,
          emergencyId = emergencyId,
          circleId = circleId
        )
        return
      }
      "SOS_CANCELLED" -> {
        SosAlarmService.stop(applicationContext)
        return
      }
    }

    super.onMessageReceived(remoteMessage)
  }
}
