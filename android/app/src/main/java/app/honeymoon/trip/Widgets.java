package app.honeymoon.trip;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.view.View;
import android.widget.RemoteViews;

import org.json.JSONArray;
import org.json.JSONObject;

/**
 * 홈 화면 위젯 2개(다음 일정 · 오늘 예약)를 그리는 곳.
 * 서버 내용은 30분마다(또는 위젯을 연결할 때) 새로 받고, 그 사이엔 저장된 내용으로
 * "몇 분 뒤"와 다음 일정을 휴대폰 시계에 맞춰 다시 그립니다.
 */
final class Widgets {
    private Widgets() {}

    private static final long STALE_MS = 25 * 60 * 1000L;

    /** 모든 위젯 새로 그리기. fetch=true 면 서버에서 새로 받고, false 면 오래됐을 때만 받음. (백그라운드 스레드에서 부를 것) */
    static void refreshAll(Context c, boolean fetch) {
        if (fetch || System.currentTimeMillis() - WidgetData.fetchedAt(c) > STALE_MS) WidgetData.fetch(c);
        AppWidgetManager m = AppWidgetManager.getInstance(c);
        JSONObject d = WidgetData.cached(c);
        long nextAlarm = 0;
        for (int id : m.getAppWidgetIds(new ComponentName(c, NextPlanWidget.class))) {
            long t = renderNext(c, m, id, d);
            if (t > 0 && (nextAlarm == 0 || t < nextAlarm)) nextAlarm = t;
        }
        for (int id : m.getAppWidgetIds(new ComponentName(c, BookingWidget.class))) renderBooking(c, m, id, d);
        if (nextAlarm > 0) scheduleRedraw(c, nextAlarm);
    }

    // ── 누르면 열기 ───────────────────────────────────────
    static PendingIntent openApp(Context c, String path, int req) {
        Intent i = new Intent(Intent.ACTION_VIEW, Uri.parse(WidgetData.host(c) + path));
        i.setPackage(c.getPackageName());
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        return PendingIntent.getActivity(c, req, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    static PendingIntent openUrl(Context c, String url, int req) {
        Intent i = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        return PendingIntent.getActivity(c, req, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    /** 다음 일정이 바뀌는 때에 다시 그리기 (휴대폰이 깨어 있을 때만, 배터리 영향 없음) */
    private static void scheduleRedraw(Context c, long at) {
        AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        Intent i = new Intent(c, NextPlanWidget.class).setAction(NextPlanWidget.ACTION_REDRAW);
        PendingIntent pi = PendingIntent.getBroadcast(c, 900, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        am.set(AlarmManager.RTC, at, pi);
    }

    private static String untilText(long ms, boolean tomorrow) {
        if (tomorrow) return "내일";
        long min = Math.round(ms / 60000.0);
        if (min <= 0) return "지금";
        if (min < 60) return min + "분 뒤";
        long h = min / 60, m = min % 60;
        return m == 0 ? h + "시간 뒤" : h + "시간 " + m + "분 뒤";
    }

    // ── ① 다음 일정 (4×2) ────────────────────────────────
    /** 그린 뒤 다시 그려야 할 시각(밀리초)을 돌려줌. 없으면 0 */
    static long renderNext(Context c, AppWidgetManager m, int id, JSONObject d) {
        RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.widget_next);
        v.setOnClickPendingIntent(R.id.w_root, openApp(c, "/?tab=today", 100 + id % 1000));
        long redraw = 0;
        v.setViewVisibility(R.id.w_before, View.GONE);
        v.setViewVisibility(R.id.w_during, View.GONE);
        v.setViewVisibility(R.id.w_msg, View.GONE);
        v.setTextViewText(R.id.w_head_right, "");

        if (!WidgetData.linked(c) || d == null) {
            v.setTextViewText(R.id.w_head, "Two Tickets");
            message(v, WidgetData.linked(c) ? "인터넷에 연결되면 일정이 보여요" : "눌러서 위젯을 연결해 주세요");
            if (!WidgetData.linked(c)) v.setOnClickPendingIntent(R.id.w_root, openApp(c, "/?tab=more&widget=link", 300 + id % 1000));
            m.updateAppWidget(id, v);
            return 0;
        }
        String phase = d.optString("phase");
        String trip = d.optString("trip", "Two Tickets");
        if ("before".equals(phase)) {
            JSONObject b = d.optJSONObject("before");
            v.setTextViewText(R.id.w_head, "Two Tickets");
            v.setTextViewText(R.id.w_head_right, trip);
            if (b != null) {
                int dday = b.optInt("dday");
                v.setViewVisibility(R.id.w_before, View.VISIBLE);
                v.setTextViewText(R.id.w_dday, dday == 0 ? "D-DAY" : "D-" + dday);
                v.setTextViewText(R.id.w_start, b.optString("start"));
                JSONArray gaps = b.optJSONArray("gaps");
                StringBuilder sb = new StringBuilder();
                if (gaps == null || gaps.length() == 0) sb.append("준비가 모두 끝났어요 👍");
                else {
                    sb.append("아직 안 된 준비");
                    for (int i = 0; i < gaps.length() && i < 4; i++) sb.append("\n· ").append(gaps.optString(i));
                }
                v.setTextViewText(R.id.w_gaps, sb.toString());
                v.setTextViewText(R.id.w_foot, b.optString("foot"));
            }
        } else if ("during".equals(phase)) {
            v.setTextViewText(R.id.w_head, d.optString("dayLabel", trip));
            JSONArray plans = d.optJSONArray("plans");
            long now = System.currentTimeMillis();
            int cur = -1;
            if (plans != null) {
                for (int i = 0; i < plans.length(); i++) {
                    // 시작하고 10분까지는 그 일정을 보여 줌
                    if (plans.optJSONObject(i).optLong("at") + 10 * 60000L > now) {
                        cur = i;
                        break;
                    }
                }
            }
            if (cur < 0) {
                message(v, "오늘 남은 일정이 없어요 🌙");
                v.setOnClickPendingIntent(R.id.w_root, openApp(c, "/?tab=plans", 400 + id % 1000));
            } else {
                JSONObject p = plans.optJSONObject(cur);
                long at = p.optLong("at");
                boolean tomorrow = p.optBoolean("tomorrow");
                v.setViewVisibility(R.id.w_during, View.VISIBLE);
                v.setTextViewText(R.id.w_time, p.optString("time"));
                v.setTextViewText(R.id.w_until, untilText(at - now, tomorrow));
                v.setTextViewText(R.id.w_title, p.optString("title"));
                String place = p.optString("place");
                v.setTextViewText(R.id.w_place, place.isEmpty() ? "" : "📍 " + place);
                v.setViewVisibility(R.id.w_place, place.isEmpty() ? View.GONE : View.VISIBLE);
                String prep = p.optString("prep");
                v.setTextViewText(R.id.w_prep, "🎒 " + prep);
                v.setViewVisibility(R.id.w_prep, prep.isEmpty() ? View.GONE : View.VISIBLE);
                String nav = p.optString("nav");
                v.setViewVisibility(R.id.w_nav, nav.isEmpty() ? View.GONE : View.VISIBLE);
                if (!nav.isEmpty()) v.setOnClickPendingIntent(R.id.w_nav, openUrl(c, nav, 500 + id % 1000));
                v.setOnClickPendingIntent(R.id.w_root, openApp(c, p.optString("url", "/?tab=plans"), 600 + id % 1000));
                if (cur + 1 < plans.length()) {
                    JSONObject n = plans.optJSONObject(cur + 1);
                    String when = (n.optBoolean("tomorrow") && !tomorrow ? "내일 " : "") + n.optString("time");
                    v.setTextViewText(R.id.w_next, "그다음  " + when + " " + n.optString("title"));
                    v.setViewVisibility(R.id.w_next, View.VISIBLE);
                } else v.setViewVisibility(R.id.w_next, View.GONE);
                // "몇 분 뒤"를 맞추려고 10분마다, 그리고 이 일정이 끝나 다음으로 넘어갈 때 다시 그림
                redraw = Math.min(at + 10 * 60000L + 1000, now + 10 * 60000L);
            }
        } else if ("after".equals(phase)) {
            v.setTextViewText(R.id.w_head, trip);
            message(v, "여행이 끝났어요. 수고했어요 💕");
        } else {
            v.setTextViewText(R.id.w_head, "Two Tickets");
            message(v, d.optString("title", "여행을 만들어 주세요"));
        }
        m.updateAppWidget(id, v);
        return redraw;
    }

    private static void message(RemoteViews v, String text) {
        v.setViewVisibility(R.id.w_msg, View.VISIBLE);
        v.setTextViewText(R.id.w_msg, text);
    }

    // ── ② 오늘 예약 (4×1) ────────────────────────────────
    static void renderBooking(Context c, AppWidgetManager m, int id, JSONObject d) {
        RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.widget_booking);
        v.setOnClickPendingIntent(R.id.b_root, openApp(c, "/?tab=bookings", 700 + id % 1000));
        v.setTextViewText(R.id.b_head_right, "");
        v.setViewVisibility(R.id.b_row, View.GONE);
        v.setViewVisibility(R.id.b_msg, View.VISIBLE);
        if (!WidgetData.linked(c) || d == null) {
            v.setTextViewText(R.id.b_msg, WidgetData.linked(c) ? "인터넷에 연결되면 예약이 보여요" : "눌러서 위젯을 연결해 주세요");
            if (!WidgetData.linked(c)) v.setOnClickPendingIntent(R.id.b_root, openApp(c, "/?tab=more&widget=link", 800 + id % 1000));
            m.updateAppWidget(id, v);
            return;
        }
        JSONArray list = d.optJSONArray("bookings");
        if (list != null && list.length() > 0) {
            JSONObject b = list.optJSONObject(0);
            v.setViewVisibility(R.id.b_msg, View.GONE);
            v.setViewVisibility(R.id.b_row, View.VISIBLE);
            v.setTextViewText(R.id.b_title, b.optString("title"));
            v.setTextViewText(R.id.b_sub, b.optString("sub"));
            v.setTextViewText(R.id.b_head_right, list.length() > 1 ? "외 " + (list.length() - 1) + "개" : "1개");
            v.setTextViewText(R.id.b_btn, b.optBoolean("voucher") ? "바우처" : "열기");
            PendingIntent open = openApp(c, b.optString("url", "/?tab=bookings"), 900 + id % 1000);
            v.setOnClickPendingIntent(R.id.b_btn, open);
            v.setOnClickPendingIntent(R.id.b_root, open);
        } else {
            String next = d.optString("nextBooking");
            v.setTextViewText(R.id.b_msg, "오늘은 예약이 없어요" + (next.isEmpty() ? "" : "\n" + next));
        }
        m.updateAppWidget(id, v);
    }
}
