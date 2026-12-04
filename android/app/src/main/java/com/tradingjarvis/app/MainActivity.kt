package com.tradingjarvis.app

import android.annotation.SuppressLint
import android.content.Intent
import android.graphics.Bitmap
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.view.View
import android.webkit.JavascriptInterface
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Button
import android.widget.LinearLayout
import android.widget.ProgressBar
import android.widget.TextView
import androidx.activity.OnBackPressedCallback
import androidx.appcompat.app.AppCompatActivity
import androidx.swiperefreshlayout.widget.SwipeRefreshLayout

class MainActivity : AppCompatActivity() {

    private lateinit var webView: WebView
    private lateinit var swipeRefresh: SwipeRefreshLayout
    private lateinit var progressBar: ProgressBar
    private lateinit var offlineOverlay: LinearLayout
    private lateinit var offlineMessage: TextView
    private lateinit var reconnectButton: Button
    private lateinit var networkMonitor: NetworkMonitor

    private val baseUrl: String = BuildConfig.APP_BASE_URL
    private val allowedHost: String? by lazy { Uri.parse(baseUrl).host }
    private var hadLoadError: Boolean = false

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_main)

        webView = findViewById(R.id.tradingWebView)
        swipeRefresh = findViewById(R.id.swipeRefresh)
        progressBar = findViewById(R.id.loadingProgress)
        offlineOverlay = findViewById(R.id.offlineOverlay)
        offlineMessage = findViewById(R.id.offlineMessage)
        reconnectButton = findViewById(R.id.reconnectButton)

        networkMonitor = NetworkMonitor(this) { connected ->
            runOnUiThread {
                if (connected) {
                    if (hadLoadError || offlineOverlay.visibility == View.VISIBLE) {
                        offlineOverlay.visibility = View.GONE
                        hadLoadError = false
                        webView.loadUrl(webView.url ?: baseUrl)
                    } else {
                        // Notify Trading Jarvis frontend to restart live SSE stream immediately
                        webView.evaluateJavascript(
                            "window.dispatchEvent(new Event('jarvis:network-restored'));",
                            null
                        )
                    }
                } else {
                    showOfflineState("Internet connection interrupted. Waiting to reconnect...")
                }
            }
        }

        configureWebView()

        swipeRefresh.setColorSchemeResources(R.color.jarvis_blue, R.color.jarvis_emerald)
        swipeRefresh.setProgressBackgroundColorSchemeResource(R.color.jarvis_surface)
        swipeRefresh.setOnRefreshListener {
            reconnectNow()
        }

        reconnectButton.setOnClickListener {
            reconnectNow()
        }

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (webView.canGoBack()) {
                    webView.goBack()
                } else {
                    finish()
                }
            }
        })

        if (savedInstanceState != null) {
            webView.restoreState(savedInstanceState)
        } else {
            loadTradingJarvis()
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun configureWebView() {
        webView.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            databaseEnabled = true
            cacheMode = WebSettings.LOAD_DEFAULT
            useWideViewPort = true
            loadWithOverviewMode = true
            builtInZoomControls = false
            displayZoomControls = false
            mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
            // Security hardening: disable local file/content URI access
            allowFileAccess = false
            allowContentAccess = false
            mediaPlaybackRequiresUserGesture = false
            javaScriptCanOpenWindowsAutomatically = false
        }

        webView.addJavascriptInterface(JarvisAndroidBridge(), "AndroidJarvis")

        webView.webChromeClient = object : WebChromeClient() {
            override fun onProgressChanged(view: WebView?, newProgress: Int) {
                progressBar.progress = newProgress
                progressBar.visibility = if (newProgress in 1..99) View.VISIBLE else View.GONE
            }
        }

        webView.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView?, request: WebResourceRequest?): Boolean {
                val uri = request?.url ?: return false
                val scheme = uri.scheme?.lowercase()
                if (scheme != "https" && scheme != "http") {
                    return true
                }
                // Keep Trading Jarvis navigation inside the WebView; open external news links in browser
                if (allowedHost != null && uri.host.equals(allowedHost, ignoreCase = true)) {
                    return false
                }
                startActivity(Intent(Intent.ACTION_VIEW, uri))
                return true
            }

            override fun onPageStarted(view: WebView?, url: String?, favicon: Bitmap?) {
                hadLoadError = false
                offlineOverlay.visibility = View.GONE
                progressBar.visibility = View.VISIBLE
            }

            override fun onPageFinished(view: WebView?, url: String?) {
                swipeRefresh.isRefreshing = false
                progressBar.visibility = View.GONE
                if (!hadLoadError) {
                    offlineOverlay.visibility = View.GONE
                }
            }

            override fun onReceivedError(
                view: WebView?,
                request: WebResourceRequest?,
                error: WebResourceError?
            ) {
                if (request?.isForMainFrame == true) {
                    hadLoadError = true
                    swipeRefresh.isRefreshing = false
                    progressBar.visibility = View.GONE
                    val detail = error?.description?.toString() ?: "Unable to reach Trading Jarvis backend."
                    showOfflineState("Connection issue: $detail")
                }
            }
        }
    }

    private fun loadTradingJarvis() {
        if (!networkMonitor.isCurrentlyConnected()) {
            showOfflineState("No internet connection detected. Connect to Wi-Fi or mobile data and tap Reconnect.")
            return
        }
        offlineOverlay.visibility = View.GONE
        webView.loadUrl(baseUrl)
    }

    private fun reconnectNow() {
        if (!networkMonitor.isCurrentlyConnected()) {
            swipeRefresh.isRefreshing = false
            showOfflineState("Still offline. Please check your internet connection.")
            return
        }
        hadLoadError = false
        offlineOverlay.visibility = View.GONE
        val target = webView.url?.takeIf { it.startsWith("http") } ?: baseUrl
        webView.loadUrl(target)
    }

    private fun showOfflineState(message: String) {
        offlineMessage.text = message
        offlineOverlay.visibility = View.VISIBLE
    }

    override fun onStart() {
        super.onStart()
        networkMonitor.start()
    }

    override fun onStop() {
        super.onStop()
        networkMonitor.stop()
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        webView.saveState(outState)
    }

    override fun onDestroy() {
        webView.destroy()
        super.onDestroy()
    }

    inner class JarvisAndroidBridge {
        @JavascriptInterface
        fun isAndroidWebView(): Boolean = true

        @JavascriptInterface
        fun getAndroidVersion(): String = "Android ${Build.VERSION.RELEASE} (API ${Build.VERSION.SDK_INT})"

        @JavascriptInterface
        fun isNetworkConnected(): Boolean = networkMonitor.isCurrentlyConnected()

        @JavascriptInterface
        fun triggerReconnect() {
            runOnUiThread { reconnectNow() }
        }
    }
}
