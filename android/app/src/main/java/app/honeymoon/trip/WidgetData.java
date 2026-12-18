package app.honeymoon.trip;

import android.content.Context;
import android.content.SharedPreferences;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.net.URLEncoder;
import java.util.TimeZone;

/**
 * 홈 화면 위젯이 쓰는 데이터: 위젯 전용 열쇠(앱에서 "위젯 연결"로 받음)로 우리 서버의 /api/widget 을 읽고,
 * 마지막으로 받은 내용을 휴대폰에 저장해 둡니다 (인터넷이 없어도 마지막 내용은 보이게).
 */
final class WidgetData {
    private static final String PREFS = "widget";
    private static final String KEY_TOKEN = "token", KEY_JSON = "json", KEY_AT = "fetchedAt";

    private WidgetData() {}

    static SharedPreferences prefs(Context c) {
        return c.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    static String host(Context c) {
        return "https://" + c.getString(R.string.hostName);
    }

    static boolean linked(Context c) {
        return !prefs(c).getString(KEY_TOKEN, "").isEmpty();
    }

    static void saveToken(Context c, String token) {
        prefs(c).edit().putString(KEY_TOKEN, token).remove(KEY_JSON).putLong(KEY_AT, 0).apply();
    }

    /** 마지막으로 받은 내용 (없으면 null) */
    static JSONObject cached(Context c) {
        String s = prefs(c).getString(KEY_JSON, null);
        if (s == null) return null;
        try {
            return new JSONObject(s);
        } catch (Exception e) {
            return null;
        }
    }

    static long fetchedAt(Context c) {
        return prefs(c).getLong(KEY_AT, 0);
    }

    /** 서버에서 새로 받기. 실패하면 false (그때는 저장된 내용을 그대로 씀). 열쇠가 무효면 연결을 풀어 다시 연결하게 함. */
    static boolean fetch(Context c) {
        String token = prefs(c).getString(KEY_TOKEN, "");
        if (token.isEmpty()) return false;
        HttpURLConnection con = null;
        try {
            String tz = URLEncoder.encode(TimeZone.getDefault().getID(), "UTF-8");
            con = (HttpURLConnection) new URL(host(c) + "/api/widget?tz=" + tz).openConnection();
            con.setInstanceFollowRedirects(false);
            con.setConnectTimeout(8000);
            con.setReadTimeout(8000);
            con.setRequestProperty("x-widget-token", token);
            con.setRequestProperty("accept", "application/json");
            int code = con.getResponseCode();
            if (code == 401) {
                prefs(c).edit().remove(KEY_TOKEN).remove(KEY_JSON).apply();
                return false;
            }
            if (code != 200) return false;
            InputStream in = con.getInputStream();
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buf = new byte[8192];
            int n;
            while ((n = in.read(buf)) > 0) {
                out.write(buf, 0, n);
                if (out.size() > 512 * 1024) return false;
            }
            String body = out.toString("UTF-8");
            new JSONObject(body); // 형식 확인
            prefs(c).edit().putString(KEY_JSON, body).putLong(KEY_AT, System.currentTimeMillis()).apply();
            return true;
        } catch (Exception e) {
            return false;
        } finally {
            if (con != null) con.disconnect();
        }
    }
}
