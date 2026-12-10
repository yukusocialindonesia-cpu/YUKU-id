package yuku.app;

import android.graphics.Color;
import android.os.Build;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.widget.FrameLayout;

import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;

import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "YukuSystemBars")
public class YukuSystemBarsPlugin extends Plugin {
    private FrameLayout decor;
    private View statusBarSurface;
    private View navigationBarSurface;
    private boolean homeRoute;

    @PluginMethod
    public void setRouteMode(PluginCall call) {
        homeRoute = call.getBoolean("home", false);

        getActivity().runOnUiThread(() -> {
            Window window = getActivity().getWindow();
            window.setStatusBarColor(Color.TRANSPARENT);
            window.setNavigationBarColor(Color.TRANSPARENT);

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                window.setStatusBarContrastEnforced(false);
                window.setNavigationBarContrastEnforced(false);
            }

            WindowInsetsControllerCompat controller =
                new WindowInsetsControllerCompat(window, window.getDecorView());
            controller.setAppearanceLightStatusBars(!homeRoute);
            // The Android navigation bar stays on a white surface on every route.
            controller.setAppearanceLightNavigationBars(true);

            View decorView = window.getDecorView();
            if (!(decorView instanceof FrameLayout)) {
                call.reject("Android decor view bukan FrameLayout");
                return;
            }

            decor = (FrameLayout) decorView;
            ensureSystemBarSurfaces();
            updateSystemBarInsets(ViewCompat.getRootWindowInsets(decor));
            ViewCompat.setOnApplyWindowInsetsListener(decor, (view, insets) -> {
                updateSystemBarInsets(insets);
                return insets;
            });
            ViewCompat.requestApplyInsets(decor);
            call.resolve();
        });
    }

    private void ensureSystemBarSurfaces() {
        if (statusBarSurface == null || statusBarSurface.getParent() != decor) {
            statusBarSurface = createSurface();
            FrameLayout.LayoutParams params = new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, 0, Gravity.TOP
            );
            decor.addView(statusBarSurface, params);
        }

        if (navigationBarSurface == null || navigationBarSurface.getParent() != decor) {
            navigationBarSurface = createSurface();
            FrameLayout.LayoutParams params = new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, 0, Gravity.BOTTOM
            );
            decor.addView(navigationBarSurface, params);
        }

        statusBarSurface.setBackgroundColor(homeRoute ? Color.TRANSPARENT : Color.WHITE);
        navigationBarSurface.setBackgroundColor(Color.WHITE);
        statusBarSurface.bringToFront();
        navigationBarSurface.bringToFront();
    }

    private View createSurface() {
        View surface = new View(getContext());
        surface.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO);
        surface.setClickable(false);
        surface.setFocusable(false);
        return surface;
    }

    private void updateSystemBarInsets(WindowInsetsCompat insets) {
        if (decor == null || insets == null) return;

        Insets statusInsets = insets.getInsets(WindowInsetsCompat.Type.statusBars());
        Insets navigationInsets = insets.getInsets(
            WindowInsetsCompat.Type.navigationBars() | WindowInsetsCompat.Type.displayCutout()
        );

        updateSurfaceHeight(statusBarSurface, statusInsets.top, Gravity.TOP);
        updateSurfaceHeight(navigationBarSurface, navigationInsets.bottom, Gravity.BOTTOM);
        if (statusBarSurface != null) {
            statusBarSurface.setBackgroundColor(homeRoute ? Color.TRANSPARENT : Color.WHITE);
        }
        if (navigationBarSurface != null) {
            navigationBarSurface.setBackgroundColor(Color.WHITE);
        }
    }

    private void updateSurfaceHeight(View surface, int height, int gravity) {
        if (surface == null) return;
        ViewGroup.LayoutParams rawParams = surface.getLayoutParams();
        if (!(rawParams instanceof FrameLayout.LayoutParams)) return;

        FrameLayout.LayoutParams params = (FrameLayout.LayoutParams) rawParams;
        if (params.height != height || params.gravity != gravity) {
            params.height = height;
            params.gravity = gravity;
            surface.setLayoutParams(params);
        }
    }
}
