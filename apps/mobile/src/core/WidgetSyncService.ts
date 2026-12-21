import { NativeModules, Platform } from 'react-native';

export interface WidgetSyncPayload {
  circleName: string;
  safetyStatus: string;
  weatherLabel: string;
  tasks: string[];
  listTitle: string;
  listPendingCount: number;
  listItems: string[];
}

export class WidgetSyncService {
  public static sync(payload: WidgetSyncPayload): void {
    if (Platform.OS !== 'android') return;
    try {
      const bridge = NativeModules.OurNestWidgetBridge;
      if (bridge?.updateWidgetData) {
        bridge.updateWidgetData(JSON.stringify(payload));
      }
    } catch {}
  }

  public static async pinWidget(widgetType: 'safety' | 'tasks' | 'lists'): Promise<boolean> {
    if (Platform.OS !== 'android') return false;
    try {
      const bridge = NativeModules.OurNestWidgetBridge;
      if (bridge?.requestPinWidget) {
        return Boolean(await bridge.requestPinWidget(widgetType));
      }
    } catch {}
    return false;
  }
}
