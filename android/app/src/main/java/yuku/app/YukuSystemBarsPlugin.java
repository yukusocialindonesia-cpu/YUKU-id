package yuku.app;

import android.graphics.Color;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.widget.FrameLayout;

import androidx.core.view.WindowInsetsControllerCompat;

import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "YukuSystemBars")
public class YukuSystemBarsPlugin extends Plugin {
    private View statusBarSurface;
    private FrameLayout decor;

    @PluginMethod
    public void setRouteMode(PluginCall call) {
        boolean isHome = call.getBoolean("home", false);
        getActivity().runOnUiThread(() -> {
            Window window = getActivity().getWindow();
            window.setStatusBarColor(Color.TRANSPARENT);

            WindowInsetsControllerCompat controller =
                new WindowInsetsControllerCompat(window, window.getDecorView());
            controller.setAppearanceLightStatusBars(!isHome);

            View decorView = window.getDecorView();
            if (!(decorView instanceof FrameLayout)) {
                call.reject("Android decor view bukan FrameLayout");
                return;
            }
            decor = (FrameLayout) decorView;

            if (statusBarSurface == null || statusBarSurface.getParent() != decor) {
                statusBarSurface = new View(getContext());
                statusBarSurface.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO);
                statusBarSurface.setClickable(false);
                statusBarSurface.setFocusable(false);
                FrameLayout.LayoutParams params = new FrameLayout.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT,
                    statusBarHeight(),
                    Gravity.TOP
                );
                decor.addView(statusBarSurface, params);
            }

            // This native surface occupies the actual system-bar region. It does
            // not change WebView sizing, page padding, or any route's CSS layout.
            statusBarSurface.setBackgroundColor(isHome ? Color.TRANSPARENT : Color.WHITE);
            statusBarSurface.bringToFront();
            call.resolve();
        });
    }

    private int statusBarHeight() {
        int resourceId = getContext().getResources().getIdentifier(
            "status_bar_height", "dimen", "android"
        );
        return resourceId > 0
            ? getContext().getResources().getDimensionPixelSize(resourceId)
            : (int) (24 * getContext().getResources().getDisplayMetrics().density);
    }
}
