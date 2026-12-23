# WavCam ProGuard rules (keep WebView & ZXing intact if minify is enabled later)
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}
