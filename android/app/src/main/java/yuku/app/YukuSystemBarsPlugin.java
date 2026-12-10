package yuku.app;

import android.graphics.Color;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.view.WindowInsets;
import android.widget.FrameLayout;

import androidx.core.view.ViewCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;

import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "YukuSystemBars")
public class YukuSystemBarsPlugin extends Plugin {
    private View statusBarSurface;
    private ViewGroup content;

    @PluginMethod
    public void setRouteMode(PluginCall call) {
        boolean isHome = call.getBoolean("home", false);
        getActivity().runOnUiThread(() -> {
            Window window = getActivity().getWindow();
            window.setStatusBarColor(Color.TRANSPARENT);

            WindowInsetsControllerCompat controller =
                new WindowInsetsControllerCompat(window, window.getDecorView());
            controller.setAppearanceLightStatusBars(!isHome);

            View root = getActivity().findViewById(android.R.id.content);
            if (!(root instanceof ViewGroup)) {
                call.reject("Root Android content view tidak tersedia");
                return;
            }
            content = (ViewGroup) root;

            if (statusBarSurface == null || statusBarSurface.getParent() != content) {
                statusBarSurface = new View(getContext());
                statusBarSurface.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO);
                statusBarSurface.setClickable(false);
                statusBarSurface.setFocusable(false);
                statusBarSurface.setElevation(16f * getContext().getResources().getDisplayMetrics().density);
                FrameLayout.LayoutParams params = new FrameLayout.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT,
                    statusBarHeight(),
                    Gravity.TOP
                );
                content.addView(statusBarSurface, params);

                ViewCompat.setOnApplyWindowInsetsListener(content, (view, insets) -> {
                    updateSurfaceHeight(insets.getInsets(WindowInsetsCompat.Type.statusBars()).top);
                    return insets;
                });
                ViewCompat.requestApplyInsets(content);
            }

            statusBarSurface.setBackgroundColor(isHome ? Color.TRANSPARENT : Color.WHITE);
            updateSurfaceHeight(currentStatusBarHeight());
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

    private int currentStatusBarHeight() {
        if (content != null) {
            WindowInsetsCompat insets = ViewCompat.getRootWindowInsets(content);
            if (insets != null) {
                int top = insets.getInsets(WindowInsetsCompat.Type.statusBars()).top;
                if (top > 0) return top;
            }
        }
        return statusBarHeight();
    }

    private void updateSurfaceHeight(int height) {
        if (statusBarSurface == null || height <= 0) return;
        ViewGroup.LayoutParams existing = statusBarSurface.getLayoutParams();
        if (existing != null && existing.height != height) {
            existing.height = height;
            statusBarSurface.setLayoutParams(existing);
        }
    }
}
