package app.honeymoon.trip;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.content.Intent;

/** 홈 화면 위젯 ① 다음 일정 (4×2). 그리는 일은 Widgets 가 함 */
public class NextPlanWidget extends AppWidgetProvider {
    static final String ACTION_REDRAW = "app.honeymoon.trip.WIDGET_REDRAW";

    @Override
    public void onReceive(Context context, Intent intent) {
        if (ACTION_REDRAW.equals(intent.getAction())) {
            refresh(context, false);
            return;
        }
        super.onReceive(context, intent);
    }

    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        refresh(context, false);
    }

    /** 네트워크는 백그라운드에서 (위젯 쪽 최대 10초 안에 끝냄) */
    void refresh(Context context, boolean fetch) {
        final PendingResult result = goAsync();
        final Context app = context.getApplicationContext();
        new Thread(() -> {
            try {
                Widgets.refreshAll(app, fetch);
            } finally {
                result.finish();
            }
        }).start();
    }
}
