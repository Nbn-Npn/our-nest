package com.guardiannet.app.widgets

import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.Context
import android.widget.RemoteViews
import com.guardiannet.app.R

class SafetySosWidgetProvider : AppWidgetProvider() {
  override fun onUpdate(context: Context, appWidgetManager: AppWidgetManager, appWidgetIds: IntArray) {
    for (widgetId in appWidgetIds) {
      updateWidget(context, appWidgetManager, widgetId)
    }
  }

  companion object {
    fun updateWidget(context: Context, appWidgetManager: AppWidgetManager, widgetId: Int) {
      val data = WidgetStorage.readPayload(context)
      val views = RemoteViews(context.packageName, R.layout.widget_safety_sos)

      val circleName = data.optString("circleName", "OUR NEST").ifBlank { "OUR NEST" }
      val safetyStatus = data.optString("safetyStatus", "Family Circle Protected").ifBlank { "Family Circle Protected" }
      val weatherLabel = data.optString("weatherLabel", "Live").ifBlank { "Live" }

      views.setTextViewText(R.id.widget_circle_name, circleName)
      views.setTextViewText(R.id.widget_safety_status, safetyStatus)
      views.setTextViewText(R.id.widget_weather_pill, weatherLabel)

      views.setOnClickPendingIntent(R.id.widget_safety_root, WidgetStorage.deepLinkPendingIntent(context, "com.guardiannet.app://map", 100))
      views.setOnClickPendingIntent(R.id.widget_btn_sos, WidgetStorage.deepLinkPendingIntent(context, "com.guardiannet.app://sos", 101))
      views.setOnClickPendingIntent(R.id.widget_btn_guard, WidgetStorage.deepLinkPendingIntent(context, "com.guardiannet.app://walkhome", 102))

      appWidgetManager.updateAppWidget(widgetId, views)
    }
  }
}
