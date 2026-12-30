export const BUILD_GRADLE_KTS = `plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

/**
 * Tailored specifically for your attached head unit:
 * - CPU: ARMv7 Processor rev 5 (v7l) -> armeabi-v7a (32-bit)
 * - Baseband / SoC: sc7731e_modem (Spreadtrum/Unisoc SC7731E)
 * - RAM: 4.0GB | Internal storage: 32.0GB
 * - Resolution: 1280x720 landscape
 * - MCU: Ts7.4.6-100-10-A3A39D-220311
 * - System: V12.1.1_20230309.144559_THEME1
 */
android {
    namespace = "qa.camry.launcher210178"
    compileSdk = 34

    defaultConfig {
        applicationId = "qa.camry.launcher210178"
        minSdk = 26
        targetSdk = 33
        versionCode = 1
        versionName = "1.0.0-ts7"

        ndk {
            // Exact ABI for ARMv7 Processor rev 5 (v7l), plus arm64-v8a for modern phones
            abiFilters += listOf("armeabi-v7a", "arm64-v8a")
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions {
        jvmTarget = "17"
    }
}

dependencies {
    implementation("androidx.core:core-ktx:1.12.0")
    implementation("androidx.appcompat:appcompat:1.6.1")
    implementation("androidx.webkit:webkit:1.9.0")
}`;

export const ANDROID_MANIFEST_XML = `<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android"
    package="qa.camry.launcher210178">

    <!-- Auto-start when car ignition boots TS7 SC7731E head unit -->
    <uses-permission android:name="android.permission.RECEIVE_BOOT_COMPLETED" />
    <!-- Positioning: GPS + AGPS -->
    <uses-permission android:name="android.permission.ACCESS_FINE_LOCATION" />
    <uses-permission android:name="android.permission.ACCESS_COARSE_LOCATION" />
    <!-- Local MP3 files stored on 32.0GB internal storage -->
    <uses-permission android:name="android.permission.READ_MEDIA_AUDIO" />
    <uses-permission android:name="android.permission.READ_EXTERNAL_STORAGE"
        android:maxSdkVersion="32" />
    <uses-permission android:name="android.permission.INTERNET" />
    <uses-permission android:name="android.permission.ACCESS_NETWORK_STATE" />
    <uses-permission android:name="android.permission.BLUETOOTH" />
    <uses-permission android:name="android.permission.BLUETOOTH_CONNECT" />
    <uses-permission android:name="android.permission.WAKE_LOCK" />
    <uses-permission android:name="android.permission.REQUEST_INSTALL_PACKAGES" />

    <application
        android:allowBackup="true"
        android:hardwareAccelerated="true"
        android:largeHeap="true"
        android:label="Ignis Launcher"
        android:theme="@android:style/Theme.Black.NoTitleBar.Fullscreen">

        <activity
            android:name=".MainActivity"
            android:exported="true"
            android:launchMode="singleTask"
            android:clearTaskOnLaunch="true"
            android:stateNotNeeded="true"
            android:screenOrientation="sensorLandscape"
            android:configChanges="orientation|screenSize|keyboardHidden|uiMode">

            <!-- Makes Ignis Launcher the DEFAULT Android Car HOME Launcher -->
            <intent-filter>
                <action android:name="android.intent.action.MAIN" />
                <category android:name="android.intent.category.HOME" />
                <category android:name="android.intent.category.DEFAULT" />
                <category android:name="android.intent.category.LAUNCHER" />
            </intent-filter>
        </activity>

        <!-- Starts the launcher + startup MP3 on boot & Topway TS7 ACC_ON -->
        <receiver
            android:name=".BootReceiver"
            android:enabled="true"
            android:exported="true">
            <intent-filter android:priority="999">
                <action android:name="android.intent.action.BOOT_COMPLETED" />
                <action android:name="android.intent.action.QUICKBOOT_POWERON" />
                <action android:name="com.htc.intent.action.QUICKBOOT_POWERON" />
                <action android:name="com.ts.action.ACC_ON" />
                <action android:name="com.tw.action.ACC_ON" />
            </intent-filter>
        </receiver>
    </application>
</manifest>`;

export const MAIN_ACTIVITY_KT = `package qa.camry.launcher210178

import android.Manifest
import android.annotation.SuppressLint
import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.media.AudioAttributes
import android.media.AudioManager
import android.media.MediaPlayer
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Environment
import android.view.View
import android.view.WindowManager
import android.webkit.*
import androidx.appcompat.app.AppCompatActivity
import androidx.core.app.ActivityCompat
import androidx.webkit.WebViewAssetLoader
import org.json.JSONObject
import java.io.File

/**
 * Target Hardware (verified from System Info photo):
 * - Resolution: 1280x720 landscape (immersive sticky fullscreen)
 * - CPU / SoC: ARMv7 Processor rev 5 (v7l) / sc7731e_modem
 * - RAM / Storage: 4.0GB RAM / 32.0GB Internal storage
 * - Sound Processor: PT2313 | Radio: integrated | BT: 5.0 BLE Host
 * - MCU: Ts7.4.6-100-10-A3A39D-220311
 * - System: V12.1.1_20230309.144559_THEME1
 *
 * Copy built web dist/ files into app/src/main/assets/www/
 * Copy your startup MP3 to /sdcard/Music/startup.mp3
 */
class MainActivity : AppCompatActivity() {
    private lateinit var webView: WebView
    private var startupPlayer: MediaPlayer? = null
    private val bgColor = Color.parseColor("#101114")

    /**
     * Bidirectional Kotlin <-> Three.js JavaScript Bridge for the Doha Corniche half-globe diorama.
     * The web side calls window.IgnisNativeBridge.* and Kotlin calls window.IgnisGlobeBridge.*.
     */
    inner class IgnisNativeBridge {
        @JavascriptInterface
        fun onRouteChanged(label: String, distanceKm: Double, etaMin: Int) {
            // Sync active route with native Compose HUD or cluster overlay
        }

        @JavascriptInterface
        fun onNavigationStopped() {
            // Clear native navigation state when user stops inside the globe
        }

        @JavascriptInterface
        fun onGlobeTapped() {
            // Optional haptic/audio click when user interacts with the dome
        }

        @JavascriptInterface
        fun openExternalNav(url: String) {
            runOnUiThread {
                try {
                    startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)))
                } catch (_: Exception) {}
            }
        }

        @JavascriptInterface
        fun checkForUpdatesNow() {
            AutoUpdater.checkAndUpdate(this@MainActivity, "1.0.1", force = true)
        }

        @JavascriptInterface
        fun getDeviceInfo(): String = JSONObject().apply {
            put("model", Build.MODEL)
            put("abi", Build.SUPPORTED_ABIS.firstOrNull() ?: "armeabi-v7a")
            put("mcu", "Ts7.4.6-100-10-A3A39D-220311")
        }.toString()
    }

    private fun mimeTypeForPath(path: String): String {
        return when (path.substringAfterLast('.', "").lowercase()) {
            "html", "htm" -> "text/html"
            "js", "mjs" -> "text/javascript"
            "css" -> "text/css"
            "json" -> "application/json"
            "webmanifest" -> "application/manifest+json"
            "jpg", "jpeg" -> "image/jpeg"
            "png" -> "image/png"
            "webp" -> "image/webp"
            "svg" -> "image/svg+xml"
            "woff2" -> "font/woff2"
            "mp3" -> "audio/mpeg"
            else -> MimeTypeMap.getSingleton()
                .getMimeTypeFromExtension(path.substringAfterLast('.', "").lowercase())
                ?: "application/octet-stream"
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        window.decorView.setBackgroundColor(bgColor)
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        hideSystemBars()

        val assetLoader = WebViewAssetLoader.Builder()
            .addPathHandler("/") { rawPath ->
                val clean = if (rawPath.isBlank() || rawPath == "/") "index.html" else rawPath.trimStart('/')
                try {
                    val stream = assets.open("www/$clean")
                    val mime = mimeTypeForPath(clean)
                    val charset = if (
                        mime.startsWith("text/") ||
                        mime == "application/json" ||
                        mime == "application/manifest+json"
                    ) "UTF-8" else null
                    WebResourceResponse(mime, charset, stream)
                } catch (_: Exception) {
                    null
                }
            }
            .build()

        webView = WebView(this)
        webView.setBackgroundColor(bgColor)
        webView.setLayerType(View.LAYER_TYPE_HARDWARE, null)
        setContentView(webView)

        webView.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            databaseEnabled = true
            mediaPlaybackRequiresUserGesture = false
            allowFileAccess = true
            allowContentAccess = true
            setGeolocationEnabled(true)
            cacheMode = WebSettings.LOAD_DEFAULT
            mixedContentMode = WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE
            useWideViewPort = true
            loadWithOverviewMode = true
        }

        // Launch native Android navigation (Google Maps / Waze / OsmAnd / Yandex) & dialer
        webView.webViewClient = object : WebViewClient() {
            override fun shouldInterceptRequest(
                view: WebView,
                request: WebResourceRequest
            ): WebResourceResponse? = assetLoader.shouldInterceptRequest(request.url)

            override fun shouldOverrideUrlLoading(view: WebView?, req: WebResourceRequest?): Boolean {
                val url = req?.url ?: return false
                val scheme = url.scheme ?: return false
                if (scheme in listOf("geo", "waze", "tel", "intent", "yandexnavi")) {
                    try {
                        startActivity(Intent(Intent.ACTION_VIEW, url))
                    } catch (_: Exception) {}
                    return true
                }
                return false
            }

            override fun onRenderProcessGone(view: WebView?, detail: RenderProcessGoneDetail?): Boolean {
                view?.post {
                    try { view.loadUrl("https://appassets.androidplatform.net/index.html") } catch (_: Exception) {}
                }
                return true
            }
        }

        webView.webChromeClient = object : WebChromeClient() {
            override fun onGeolocationPermissionsShowPrompt(
                origin: String?, callback: GeolocationPermissions.Callback?
            ) {
                callback?.invoke(origin, true, false)
            }
        }

        // Connect Kotlin/Compose to the Three.js Doha Corniche diorama via JS bridge
        webView.addJavascriptInterface(IgnisNativeBridge(), "IgnisNativeBridge")

        webView.loadUrl("https://appassets.androidplatform.net/index.html")
        playStartupMp3()
        AutoUpdater.startAutoCheckLoop(this, "1.0.1")

        webView.postDelayed({
            val perms = mutableListOf(
                Manifest.permission.ACCESS_FINE_LOCATION,
                Manifest.permission.ACCESS_COARSE_LOCATION
            )
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                perms.add(Manifest.permission.READ_MEDIA_AUDIO)
            } else {
                perms.add(Manifest.permission.READ_EXTERNAL_STORAGE)
            }
            ActivityCompat.requestPermissions(this, perms.toTypedArray(), 101)
        }, 450)
    }

    override fun onResume() {
        super.onResume()
        if (::webView.isInitialized) {
            webView.onResume()
            webView.resumeTimers()
        }
        hideSystemBars()
        AutoUpdater.checkAndUpdate(this, "1.0.1", force = false)
    }

    override fun onRequestPermissionsResult(
        requestCode: Int,
        permissions: Array<out String>,
        grantResults: IntArray
    ) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        if (::webView.isInitialized) {
            webView.onResume()
            webView.resumeTimers()
            webView.requestLayout()
            webView.invalidate()
        }
    }

    /** Push a destination straight into the 3D Doha Corniche dome from native Kotlin/Compose */
    fun pushDestinationToGlobe(label: String, distanceKm: Double, etaMin: Int) {
        val safeLabel = JSONObject.quote(label)
        webView.post {
            webView.evaluateJavascript(
                "window.IgnisGlobeBridge && window.IgnisGlobeBridge.setDestination($safeLabel, $distanceKm, $etaMin);",
                null
            )
        }
    }

    fun stopGlobeNavigation() {
        webView.post {
            webView.evaluateJavascript(
                "window.IgnisGlobeBridge && window.IgnisGlobeBridge.stopNavigation();",
                null
            )
        }
    }

    fun pushGpsToGlobe(lat: Double, lng: Double, heading: Double, speedKmh: Double) {
        webView.post {
            webView.evaluateJavascript(
                "window.IgnisGlobeBridge && window.IgnisGlobeBridge.updateGps($lat, $lng, $heading, $speedKmh);",
                null
            )
        }
    }

    private fun hideSystemBars() {
        @Suppress("DEPRECATION")
        window.decorView.systemUiVisibility = (
            View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                or View.SYSTEM_UI_FLAG_FULLSCREEN
                or View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                or View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                or View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                or View.SYSTEM_UI_FLAG_LAYOUT_STABLE
        )
    }

    override fun onWindowFocusChanged(hasFocus: Boolean) {
        super.onWindowFocusChanged(hasFocus)
        if (hasFocus) hideSystemBars()
    }

    private fun playStartupMp3() {
        val candidates = listOf(
            File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_MUSIC), "startup.mp3"),
            File("/sdcard/Music/startup.mp3"),
            File("/sdcard/Download/startup.mp3")
        )
        val mp3File = candidates.firstOrNull { it.exists() && it.canRead() } ?: return
        try {
            val audioMgr = getSystemService(Context.AUDIO_SERVICE) as AudioManager
            @Suppress("DEPRECATION")
            audioMgr.requestAudioFocus(null, AudioManager.STREAM_MUSIC, AudioManager.AUDIOFOCUS_GAIN)

            startupPlayer?.release()
            startupPlayer = MediaPlayer().apply {
                setAudioAttributes(
                    AudioAttributes.Builder()
                        .setUsage(AudioAttributes.USAGE_MEDIA)
                        .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC)
                        .build()
                )
                setDataSource(this@MainActivity, Uri.fromFile(mp3File))
                prepareAsync()
                setOnPreparedListener { it.start() }
            }
        } catch (_: Exception) {}
    }

    @Deprecated("Deprecated in Java")
    override fun onBackPressed() {
        // Keep Ignis Launcher pinned as the car home screen
    }

    override fun onDestroy() {
        startupPlayer?.release()
        super.onDestroy()
    }
}`;

export const BOOT_RECEIVER_KT = `package qa.camry.launcher210178

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

/**
 * Listens for Android boot AND Topway TS7 (Ts7.4.6-100-10-A3A39D-220311)
 * ignition ACC_ON broadcasts to immediately launch Ignis Launcher with startup MP3.
 */
class BootReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val action = intent.action ?: return
        if (
            action == Intent.ACTION_BOOT_COMPLETED ||
            action == "android.intent.action.QUICKBOOT_POWERON" ||
            action == "com.htc.intent.action.QUICKBOOT_POWERON" ||
            action == "com.ts.action.ACC_ON" ||
            action == "com.tw.action.ACC_ON"
        ) {
            val launch = Intent(context, MainActivity::class.java).apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
            }
            context.startActivity(launch)
        }
    }
}`;

export function downloadTextFile(filename: string, content: string) {
  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export const AUTO_UPDATER_KT = `package qa.camry.launcher210178

import android.app.DownloadManager
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.net.ConnectivityManager
import android.net.Network
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import androidx.core.content.FileProvider
import org.json.JSONObject
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import kotlin.concurrent.thread

/**
 * Checks GitHub Releases automatically on boot, resume, network reconnect, and every 15 minutes.
 * When a newer tag (e.g. v1.0.1) has an attached APK, it downloads cleanly and opens the
 * Android update installer automatically.
 */
object AutoUpdater {
    // Replace with your GitHub repository: "owner/ignis-launcher"
    private const val GITHUB_REPO = "YOUR_USER/ignis-launcher"
    private const val CHECK_INTERVAL_MS = 15L * 60L * 1000L
    private const val MIN_CHECK_GAP_MS = 90L * 1000L

    @Volatile private var lastCheckMs: Long = 0L
    @Volatile private var activeVersionDownload: String? = null
    @Volatile private var promptedInstallPerm: Boolean = false
    @Volatile private var schedulerStarted: Boolean = false
    private val mainHandler = Handler(Looper.getMainLooper())

    fun startAutoCheckLoop(context: Context, currentVersion: String) {
        val appCtx = context.applicationContext
        checkAndUpdate(appCtx, currentVersion, force = true)
        if (schedulerStarted) return
        schedulerStarted = true

        val periodic = object : Runnable {
            override fun run() {
                checkAndUpdate(appCtx, currentVersion, force = false)
                mainHandler.postDelayed(this, CHECK_INTERVAL_MS)
            }
        }
        mainHandler.postDelayed(periodic, CHECK_INTERVAL_MS)

        try {
            val cm = appCtx.getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
            cm.registerDefaultNetworkCallback(object : ConnectivityManager.NetworkCallback() {
                override fun onAvailable(network: Network) {
                    checkAndUpdate(appCtx, currentVersion, force = false)
                }
            })
        } catch (_: Exception) {}
    }

    fun checkAndUpdate(context: Context, currentVersion: String, force: Boolean = false) {
        val now = System.currentTimeMillis()
        if (!force && now - lastCheckMs < MIN_CHECK_GAP_MS) return
        lastCheckMs = now
        val appCtx = context.applicationContext

        thread {
            try {
                if (GITHUB_REPO.isBlank() || !GITHUB_REPO.contains("/")) return@thread
                val url = URL("https://api.github.com/repos/$GITHUB_REPO/releases/latest")
                val conn = (url.openConnection() as HttpURLConnection).apply {
                    connectTimeout = 10000
                    readTimeout = 10000
                    setRequestProperty("Accept", "application/vnd.github+json")
                    setRequestProperty("User-Agent", "IgnisLauncher-Android/$currentVersion")
                }
                if (conn.responseCode != 200) return@thread

                val json = JSONObject(conn.inputStream.bufferedReader().readText())
                val remoteTag = json.optString("tag_name").removePrefix("v").trim()
                if (remoteTag.isBlank() || compareVersions(remoteTag, currentVersion) <= 0) return@thread
                if (activeVersionDownload == remoteTag) return@thread

                val assets = json.optJSONArray("assets") ?: return@thread
                var apkUrl: String? = null
                for (i in 0 until assets.length()) {
                    val asset = assets.getJSONObject(i)
                    if (asset.optString("name").endsWith(".apk", ignoreCase = true)) {
                        apkUrl = asset.optString("browser_download_url")
                        break
                    }
                }
                if (apkUrl.isNullOrBlank()) return@thread

                val fileName = "ignis-update-$remoteTag.apk"
                val downloadsDir = appCtx.getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS)
                val targetFile = if (downloadsDir != null) File(downloadsDir, fileName) else null
                if (targetFile != null && targetFile.exists()) targetFile.delete()

                val dm = appCtx.getSystemService(Context.DOWNLOAD_SERVICE) as DownloadManager
                val req = DownloadManager.Request(Uri.parse(apkUrl))
                    .setTitle("Ignis Launcher v$remoteTag")
                    .setDescription("Downloading automatic update…")
                    .setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED)
                    .setMimeType("application/vnd.android.package-archive")
                    .setDestinationInExternalFilesDir(appCtx, Environment.DIRECTORY_DOWNLOADS, fileName)
                activeVersionDownload = remoteTag
                val downloadId = dm.enqueue(req)

                val receiver = object : BroadcastReceiver() {
                    override fun onReceive(ctx: Context, intent: Intent) {
                        val id = intent.getLongExtra(DownloadManager.EXTRA_DOWNLOAD_ID, -1L)
                        if (id != downloadId) return
                        try { ctx.unregisterReceiver(this) } catch (_: Exception) {}
                        activeVersionDownload = null
                        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O &&
                            !ctx.packageManager.canRequestPackageInstalls()
                        ) {
                            if (!promptedInstallPerm) {
                                promptedInstallPerm = true
                                ctx.startActivity(
                                    Intent(
                                        Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                                        Uri.parse("package:\${ctx.packageName}")
                                    ).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                                )
                            }
                            return
                        }
                        val apkUri = if (targetFile != null && targetFile.exists()) {
                            FileProvider.getUriForFile(ctx, "\${ctx.packageName}.fileprovider", targetFile)
                        } else {
                            dm.getUriForDownloadedFile(downloadId) ?: return
                        }
                        val install = Intent(Intent.ACTION_VIEW).apply {
                            setDataAndType(apkUri, "application/vnd.android.package-archive")
                            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_GRANT_READ_URI_PERMISSION)
                        }
                        ctx.startActivity(install)
                    }
                }
                val filter = IntentFilter(DownloadManager.ACTION_DOWNLOAD_COMPLETE)
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                    appCtx.registerReceiver(receiver, filter, Context.RECEIVER_EXPORTED)
                } else {
                    appCtx.registerReceiver(receiver, filter)
                }
            } catch (_: Exception) {
                activeVersionDownload = null
            }
        }
    }

    private fun compareVersions(a: String, b: String): Int {
        val pa = a.split(".").map { it.toIntOrNull() ?: 0 }
        val pb = b.split(".").map { it.toIntOrNull() ?: 0 }
        val len = maxOf(pa.size, pb.size, 3)
        for (i in 0 until len) {
            val va = pa.getOrElse(i) { 0 }
            val vb = pb.getOrElse(i) { 0 }
            if (va != vb) return va.compareTo(vb)
        }
        return 0
    }
}`;
