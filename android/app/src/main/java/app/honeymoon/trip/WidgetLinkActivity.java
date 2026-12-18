package app.honeymoon.trip;

import android.app.Activity;
import android.net.Uri;
import android.os.Bundle;
import android.widget.Toast;

/**
 * 위젯 연결: 웹 화면의 [위젯 연결하기]가 honeymoontrip://widget?token=... 으로 엽니다.
 * 위젯 전용 열쇠를 이 휴대폰에 저장하고 위젯을 바로 새로 그린 뒤 닫힙니다 (화면 없음).
 * 열쇠는 우리 서버 주소에만 보내며, 열쇠로는 위젯 요약만 읽을 수 있습니다.
 */
public class WidgetLinkActivity extends Activity {
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        Uri data = getIntent() != null ? getIntent().getData() : null;
        String token = data != null ? data.getQueryParameter("token") : null;
        if (token != null && token.matches("[A-Za-z0-9_-]{16,100}")) {
            WidgetData.saveToken(this, token);
            final android.content.Context app = getApplicationContext();
            new Thread(() -> Widgets.refreshAll(app, true)).start();
            Toast.makeText(this, "위젯을 연결했어요. 홈 화면에서 확인해 보세요.", Toast.LENGTH_LONG).show();
        } else {
            Toast.makeText(this, "위젯 연결 정보가 올바르지 않아요.", Toast.LENGTH_LONG).show();
        }
        finish();
    }
}
