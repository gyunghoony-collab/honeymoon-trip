package app.honeymoon.trip;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;

/** 홈 화면 위젯 ② 오늘 예약 (4×1). 그리는 일은 Widgets 가 함 */
public class BookingWidget extends AppWidgetProvider {
    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        final PendingResult result = goAsync();
        final Context app = context.getApplicationContext();
        new Thread(() -> {
            try {
                Widgets.refreshAll(app, false);
            } finally {
                result.finish();
            }
        }).start();
    }
}
