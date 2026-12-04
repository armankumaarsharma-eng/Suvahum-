# Keep JavaScriptInterface bridge methods exposed to Trading Jarvis WebView
-keepclassmembers class com.tradingjarvis.app.MainActivity$JarvisAndroidBridge {
    @android.webkit.JavascriptInterface <methods>;
}
