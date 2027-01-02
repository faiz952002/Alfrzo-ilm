package com.alfrzoilm.app;

import android.content.pm.ActivityInfo;
import android.os.Build;
import android.os.Bundle;

/** Shows the splash picture, then opens the website full screen (all of it is done by the library's own activity). */
public class LauncherActivity extends com.google.androidbrowserhelper.trusted.LauncherActivity {
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        // Android 8.0 and older crash when a see-through activity fixes its orientation
        if (Build.VERSION.SDK_INT > Build.VERSION_CODES.O) setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_PORTRAIT);
    }
}
