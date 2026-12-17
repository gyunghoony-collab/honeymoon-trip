package app.honeymoon.trip;

import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.content.pm.Signature;
import android.graphics.Color;
import android.graphics.Typeface;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.view.Gravity;
import android.view.View;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;

import androidx.core.content.FileProvider;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.MessageDigest;
import java.util.Arrays;
import java.util.Locale;

/**
 * 앱 안에서 바로 업데이트.
 * 1) 우리 서버에서 최신 버전 정보를 받고  2) 새 버전이면 APK 를 앱 전용 캐시 폴더(cache/updates/)로 직접 받고
 * 3) 크기·SHA-256·패키지 이름·서명 키가 지금 앱과 같은지 확인한 뒤  4) 안드로이드 설치 화면을 바로 엽니다.
 * 받을 주소는 밖에서 넘겨받지 않고 우리 서버(같은 주소)에서만 받습니다. 다른 주소로 넘기는 응답은 따라가지 않습니다.
 * 어디서 실패해도 이 창만 닫으면 앱은 그대로 쓸 수 있습니다.
 */
public class UpdateActivity extends Activity {
    private static final int STATE_CHECKING = 0, STATE_DOWNLOADING = 1, STATE_NEED_PERMISSION = 2, STATE_READY = 3, STATE_DONE = 4, STATE_ERROR = 5;

    private TextView title, message;
    private ProgressBar bar;
    private Button primary, secondary;
    private int state = STATE_CHECKING;
    private File apkFile;
    private String latestName = "";
    private volatile boolean cancelled = false;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        setFinishOnTouchOutside(false);
        buildUi();
        startCheck();
    }

    @Override
    protected void onResume() {
        super.onResume();
        // "출처를 알 수 없는 앱" 허용을 켜고 돌아오면 바로 설치 화면으로
        if (state == STATE_NEED_PERMISSION && canInstall()) openInstaller();
    }

    @Override
    protected void onDestroy() {
        cancelled = true;
        super.onDestroy();
    }

    // ── 화면 ──────────────────────────────────────────────
    private int dp(int v) {
        return Math.round(v * getResources().getDisplayMetrics().density);
    }

    private void buildUi() {
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setPadding(dp(24), dp(22), dp(24), dp(16));
        root.setMinimumWidth(dp(300));

        title = new TextView(this);
        title.setTextSize(19);
        title.setTypeface(Typeface.DEFAULT_BOLD);
        title.setTextColor(Color.rgb(0x22, 0x1d, 0x18));
        root.addView(title);

        message = new TextView(this);
        message.setTextSize(15);
        message.setTextColor(Color.rgb(0x5b, 0x52, 0x48));
        message.setLineSpacing(dp(2), 1f);
        message.setPadding(0, dp(10), 0, dp(12));
        root.addView(message);

        bar = new ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal);
        bar.setMax(100);
        root.addView(bar, new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, dp(10)));

        LinearLayout buttons = new LinearLayout(this);
        buttons.setOrientation(LinearLayout.HORIZONTAL);
        buttons.setGravity(Gravity.END);
        buttons.setPadding(0, dp(14), 0, 0);
        secondary = new Button(this, null, android.R.attr.borderlessButtonStyle);
        primary = new Button(this, null, android.R.attr.borderlessButtonStyle);
        primary.setTextColor(Color.rgb(0xB4, 0x51, 0x3A));
        primary.setTypeface(Typeface.DEFAULT_BOLD);
        buttons.addView(secondary);
        buttons.addView(primary);
        root.addView(buttons);

        setContentView(root);
    }

    private void show(int newState, String t, String m, int progress, String primaryLabel, View.OnClickListener primaryAction, String secondaryLabel) {
        show(newState, t, m, progress, primaryLabel, primaryAction, secondaryLabel, null);
    }

    private void show(int newState, String t, String m, int progress, String primaryLabel, View.OnClickListener primaryAction, String secondaryLabel, View.OnClickListener secondaryAction) {
        runOnUiThread(() -> {
            state = newState;
            title.setText(t);
            message.setText(m);
            bar.setVisibility(progress >= 0 ? View.VISIBLE : View.GONE);
            bar.setIndeterminate(progress == 101);
            if (progress >= 0 && progress <= 100) bar.setProgress(progress);
            primary.setVisibility(primaryLabel != null ? View.VISIBLE : View.GONE);
            if (primaryLabel != null) {
                primary.setText(primaryLabel);
                primary.setOnClickListener(primaryAction);
            }
            secondary.setText(secondaryLabel != null ? secondaryLabel : "닫기");
            secondary.setOnClickListener(secondaryAction != null ? secondaryAction : v -> finish());
        });
    }

    private void fail(String why) {
        show(STATE_ERROR, "업데이트하지 못했어요", why + "\n\n지금 앱은 그대로 쓸 수 있어요.", -1, "다시 시도", v -> startCheck(), "닫기");
    }

    // ── 1. 최신 버전 확인 ─────────────────────────────────
    private String server() {
        return "https://" + getString(R.string.hostName);
    }

    private void startCheck() {
        show(STATE_CHECKING, "새 버전 확인 중", "잠시만요…", 101, null, null, "닫기");
        new Thread(() -> {
            try {
                JSONObject j = new JSONObject(new String(get(server() + "/api/app/latest", 64 * 1024), "UTF-8"));
                long latestCode = j.getLong("versionCode");
                latestName = j.optString("versionName", "");
                long size = j.getLong("size");
                String sha = j.optString("sha256", "").toLowerCase(Locale.ROOT);
                String path = j.optString("url", "/honeymoon-trip.apk");
                if (!path.startsWith("/") || path.startsWith("//")) throw new Exception("최신 버전 정보가 이상해요.");
                if (latestCode <= myVersionCode()) {
                    show(STATE_DONE, "최신 버전입니다", "지금 쓰는 버전(v" + myVersionName() + ")이 가장 새 버전이에요.", -1, null, null, "닫기");
                    return;
                }
                download(server() + path, size, sha, latestCode);
            } catch (Exception e) {
                if (cancelled) return;
                if (e instanceof java.io.IOException) fail("서버에 연결하지 못했어요. 인터넷 연결을 확인해 주세요.");
                else if (e instanceof org.json.JSONException) fail("서버의 최신 버전 정보를 읽지 못했어요. 잠시 뒤 다시 시도해 주세요.");
                else fail(messageOf(e));
            }
        }).start();
    }

    // ── 2. 받기 (cache/updates/) ──────────────────────────
    private void download(String url, long size, String sha, long latestCode) throws Exception {
        File dir = new File(getCacheDir(), "updates");
        if (dir.exists()) {
            File[] old = dir.listFiles();
            if (old != null) for (File f : old) f.delete(); // 이전에 받은 파일 지우기
        } else if (!dir.mkdirs()) throw new Exception("저장 공간에 폴더를 만들지 못했어요.");
        File out = new File(dir, "honeymoon-trip-" + latestName + ".apk");
        show(STATE_DOWNLOADING, "새 버전 v" + latestName + " 받는 중", "0%", 0, null, null, "취소");

        HttpURLConnection c = open(url);
        MessageDigest md = MessageDigest.getInstance("SHA-256");
        long got = 0;
        try (InputStream in = c.getInputStream(); OutputStream os = new FileOutputStream(out)) {
            byte[] buf = new byte[64 * 1024];
            int n, last = -1;
            while ((n = in.read(buf)) > 0) {
                if (cancelled) return;
                os.write(buf, 0, n);
                md.update(buf, 0, n);
                got += n;
                int pct = size > 0 ? (int) Math.min(100, got * 100 / size) : 0;
                if (pct != last) {
                    last = pct;
                    show(STATE_DOWNLOADING, "새 버전 v" + latestName + " 받는 중", pct + "%  (" + mb(got) + " / " + mb(size) + ")", pct, null, null, "취소");
                }
            }
        } finally {
            c.disconnect();
        }

        // ── 3. 받은 파일 확인 ─────────────────────────────
        if (got != size) {
            out.delete();
            throw new Exception("받은 파일 크기가 맞지 않아요(" + mb(got) + " / " + mb(size) + "). 와이파이에서 다시 시도해 주세요.");
        }
        if (!sha.isEmpty() && !sha.equals(hex(md.digest()))) {
            out.delete();
            throw new Exception("받은 파일이 손상됐어요. 다시 시도해 주세요.");
        }
        String bad = checkArchive(out, latestCode);
        if (bad != null) {
            out.delete();
            throw new Exception(bad);
        }
        apkFile = out;
        openInstaller();
    }

    private String checkArchive(File f, long latestCode) {
        PackageManager pm = getPackageManager();
        int flags = Build.VERSION.SDK_INT >= 28 ? PackageManager.GET_SIGNING_CERTIFICATES : PackageManager.GET_SIGNATURES;
        PackageInfo info = pm.getPackageArchiveInfo(f.getAbsolutePath(), flags);
        if (info == null) return "받은 파일이 설치 파일(APK)이 아니에요. 다시 시도해 주세요.";
        if (!getPackageName().equals(info.packageName)) return "다른 앱의 설치 파일이라 설치하지 않았어요.";
        if (versionCodeOf(info) < latestCode) return "받은 파일의 버전이 맞지 않아요. 다시 시도해 주세요.";
        try {
            Signature[] theirs = signaturesOf(info);
            Signature[] mine = signaturesOf(pm.getPackageInfo(getPackageName(), flags));
            // 서명 정보를 읽을 수 있을 때만 비교 (못 읽어도 안드로이드 설치 화면이 같은 키인지 한 번 더 확인함)
            if (theirs != null && theirs.length > 0 && mine != null && mine.length > 0 && !sameSigners(theirs, mine))
                return "서명 키가 지금 앱과 달라서 설치하지 않았어요. (데이터 보호를 위해 같은 키로 만든 파일만 설치해요)";
        } catch (Exception ignored) {
        }
        return null;
    }

    // ── 4. 설치 화면 열기 ────────────────────────────────
    private boolean canInstall() {
        return Build.VERSION.SDK_INT < 26 || getPackageManager().canRequestPackageInstalls();
    }

    private void openInstaller() {
        if (apkFile == null || !apkFile.exists()) {
            startCheck();
            return;
        }
        if (!canInstall()) {
            show(STATE_NEED_PERMISSION, "설치 허용이 한 번 필요해요",
                "다음 화면에서 \"이 출처 허용\"을 켠 뒤 뒤로 돌아와 주세요. 돌아오면 바로 설치 화면이 열려요.\n(허용을 켰는데도 안 열리면 아래 [다시 설치]를 눌러 주세요)",
                -1, "설정 열기", v -> openUnknownSourcesSettings(), "다시 설치", v -> openInstaller());
            openUnknownSourcesSettings();
            return;
        }
        try {
            Uri uri = FileProvider.getUriForFile(this, getString(R.string.providerAuthority), apkFile);
            Intent i = new Intent(Intent.ACTION_VIEW)
                .setDataAndType(uri, "application/vnd.android.package-archive")
                .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
            startActivity(i);
            show(STATE_READY, "설치 화면에서 \"업데이트\"를 눌러 주세요",
                "데이터(일정·예약·사진)는 그대로 남아요. 설치 화면이 안 보이면 [다시 설치]를 눌러 주세요.",
                -1, "다시 설치", v -> openInstaller(), "닫기");
        } catch (Exception e) {
            fail("설치 화면을 열지 못했어요. (" + messageOf(e) + ")");
        }
    }

    private void openUnknownSourcesSettings() {
        if (Build.VERSION.SDK_INT < 26) return;
        try {
            startActivity(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + getPackageName())));
        } catch (Exception e) {
            startActivity(new Intent(Settings.ACTION_SETTINGS));
        }
    }

    // ── 도움 함수 ────────────────────────────────────────
    private HttpURLConnection open(String url) throws Exception {
        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
        c.setInstanceFollowRedirects(false); // 다른 주소로 넘기는 응답은 따라가지 않음
        c.setConnectTimeout(15000);
        c.setReadTimeout(30000);
        c.setRequestProperty("Cache-Control", "no-cache");
        int code = c.getResponseCode();
        if (code != 200) {
            c.disconnect();
            if (code == 404) throw new Exception("서버에 새 버전 파일이 아직 없어요. 잠시 뒤 다시 시도해 주세요.");
            throw new Exception("서버가 응답하지 않아요 (코드 " + code + "). 잠시 뒤 다시 시도해 주세요.");
        }
        return c;
    }

    private byte[] get(String url, int max) throws Exception {
        HttpURLConnection c = open(url);
        try (InputStream in = c.getInputStream(); ByteArrayOutputStream bo = new ByteArrayOutputStream()) {
            byte[] buf = new byte[8192];
            int n;
            while ((n = in.read(buf)) > 0) {
                bo.write(buf, 0, n);
                if (bo.size() > max) throw new Exception("최신 버전 정보가 너무 커요.");
            }
            return bo.toByteArray();
        } finally {
            c.disconnect();
        }
    }

    private long myVersionCode() {
        try {
            return versionCodeOf(getPackageManager().getPackageInfo(getPackageName(), 0));
        } catch (Exception e) {
            return 0;
        }
    }

    private String myVersionName() {
        try {
            return getPackageManager().getPackageInfo(getPackageName(), 0).versionName;
        } catch (Exception e) {
            return "?";
        }
    }

    @SuppressWarnings("deprecation")
    private static long versionCodeOf(PackageInfo p) {
        return Build.VERSION.SDK_INT >= 28 ? p.getLongVersionCode() : p.versionCode;
    }

    @SuppressWarnings("deprecation")
    private static Signature[] signaturesOf(PackageInfo p) {
        if (Build.VERSION.SDK_INT >= 28) return p.signingInfo == null ? null : p.signingInfo.getApkContentsSigners();
        return p.signatures;
    }

    private static boolean sameSigners(Signature[] a, Signature[] b) {
        String[] x = new String[a.length], y = new String[b.length];
        for (int i = 0; i < a.length; i++) x[i] = a[i].toCharsString();
        for (int i = 0; i < b.length; i++) y[i] = b[i].toCharsString();
        Arrays.sort(x);
        Arrays.sort(y);
        return Arrays.equals(x, y);
    }

    private static String hex(byte[] d) {
        StringBuilder sb = new StringBuilder();
        for (byte b : d) sb.append(String.format(Locale.ROOT, "%02x", b));
        return sb.toString();
    }

    private static String mb(long bytes) {
        return String.format(Locale.ROOT, "%.1fMB", bytes / 1048576.0);
    }

    private static String messageOf(Exception e) {
        return e.getMessage() != null ? e.getMessage() : "알 수 없는 오류";
    }
}
