package yuku.app;

import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        // Required for Capacitor 8 SystemBars to receive Android WindowInsets
        // and expose the real status-bar safe area to the WebView.
        EdgeToEdge.enable(this);
    }
}
