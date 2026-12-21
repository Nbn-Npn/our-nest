package com.guardiannet.app.widgets

import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.Context
import android.view.View
import android.widget.RemoteViews
import com.guardiannet.app.R

class ListsWidgetProvider : AppWidgetProvider() {
  override fun onUpdate(context: Context, appWidgetManager: AppWidgetManager, appWidgetIds: IntArray) {
    for (widgetId in appWidgetIds) {
      updateWidget(context, appWidgetManager, widgetId)
    }
  }

  companion object {
    private val ROW_IDS = intArrayOf(
      R.id.widget_list_1,
      R.id.widget_list_2,
      R.id.widget_list_3,
      R.id.widget_list_4
    )

    fun updateWidget(context: Context, appWidgetManager: AppWidgetManager, widgetId: Int) {
      val data = WidgetStorage.readPayload(context)
      val views = RemoteViews(context.packageName, R.layout.widget_lists)

      val listTitle = data.optString("listTitle", "Weekly Groceries").ifBlank { "Weekly Groceries" }
      val pendingCount = data.optInt("listPendingCount", 0)
      val itemsArray = data.optJSONArray("listItems")

      views.setTextViewText(R.id.widget_lists_title, listTitle)
      views.setTextViewText(R.id.widget_lists_badge, "$pendingCount left")

      for (i in ROW_IDS.indices) {
        if (itemsArray != null && i < itemsArray.length()) {
          val text = itemsArray.optString(i, "")
          views.setTextViewText(ROW_IDS[i], "○ $text")
          views.setViewVisibility(ROW_IDS[i], View.VISIBLE)
        } else if (i == 0) {
          views.setTextViewText(ROW_IDS[i], "Tap to open Family Lists")
          views.setViewVisibility(ROW_IDS[i], View.VISIBLE)
        } else {
          views.setViewVisibility(ROW_IDS[i], View.GONE)
        }
      }

      views.setOnClickPendingIntent(R.id.widget_lists_root, WidgetStorage.deepLinkPendingIntent(context, "com.guardiannet.app://lists", 300))

      appWidgetManager.updateAppWidget(widgetId, views)
    }
  }
}
