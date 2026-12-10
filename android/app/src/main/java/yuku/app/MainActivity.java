package yuku.app;

import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        // Explicitly enable AndroidX edge-to-edge so Capacitor SystemBars can
        // provide the real status/navigation bar insets to the WebView.
        EdgeToEdge.enable(this);
        super.onCreate(savedInstanceState);
    }
}
