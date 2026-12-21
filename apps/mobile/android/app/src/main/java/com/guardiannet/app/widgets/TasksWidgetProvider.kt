package com.guardiannet.app.widgets

import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.Context
import android.view.View
import android.widget.RemoteViews
import com.guardiannet.app.R

class TasksWidgetProvider : AppWidgetProvider() {
  override fun onUpdate(context: Context, appWidgetManager: AppWidgetManager, appWidgetIds: IntArray) {
    for (widgetId in appWidgetIds) {
      updateWidget(context, appWidgetManager, widgetId)
    }
  }

  companion object {
    private val ROW_IDS = intArrayOf(
      R.id.widget_task_1,
      R.id.widget_task_2,
      R.id.widget_task_3,
      R.id.widget_task_4
    )

    fun updateWidget(context: Context, appWidgetManager: AppWidgetManager, widgetId: Int) {
      val data = WidgetStorage.readPayload(context)
      val views = RemoteViews(context.packageName, R.layout.widget_tasks)

      val tasksArray = data.optJSONArray("tasks")
      val count = tasksArray?.length() ?: 0
      views.setTextViewText(R.id.widget_tasks_title, if (count > 0) "My Tasks ($count)" else "My Tasks")

      for (i in ROW_IDS.indices) {
        if (tasksArray != null && i < tasksArray.length()) {
          val text = tasksArray.optString(i, "")
          views.setTextViewText(ROW_IDS[i], "• $text")
          views.setViewVisibility(ROW_IDS[i], View.VISIBLE)
        } else if (i == 0) {
          views.setTextViewText(ROW_IDS[i], "All caught up for today")
          views.setViewVisibility(ROW_IDS[i], View.VISIBLE)
        } else {
          views.setViewVisibility(ROW_IDS[i], View.GONE)
        }
      }

      views.setOnClickPendingIntent(R.id.widget_tasks_root, WidgetStorage.deepLinkPendingIntent(context, "com.guardiannet.app://tasks", 200))
      views.setOnClickPendingIntent(R.id.widget_tasks_add, WidgetStorage.deepLinkPendingIntent(context, "com.guardiannet.app://tasks", 201))

      appWidgetManager.updateAppWidget(widgetId, views)
    }
  }
}
