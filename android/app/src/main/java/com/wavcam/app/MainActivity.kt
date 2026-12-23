package com.wavcam.app

import android.Manifest
import android.annotation.SuppressLint
import android.content.pm.PackageManager
import android.net.http.SslError
import android.os.Build
import android.os.Bundle
import android.view.View
import android.view.WindowManager
import android.webkit.PermissionRequest
import android.webkit.SslErrorHandler
import android.webkit.WebChromeClient
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Toast
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat
import com.journeyapps.barcodescanner.ScanContract
import com.journeyapps.barcodescanner.ScanOptions
import com.wavcam.app.databinding.ActivityMainBinding
import java.net.URI

class MainActivity : AppCompatActivity() {

    private lateinit var binding: ActivityMainBinding
    private var activePairHost: String? = null
    private var pendingWebPermission: PermissionRequest? = null

    private val permissionLauncher = registerForActivityResult(
        ActivityResultContracts.RequestMultiplePermissions()
    ) { results ->
        val camGranted = results[Manifest.permission.CAMERA] == true || hasPermission(Manifest.permission.CAMERA)
        pendingWebPermission?.let { req ->
            if (camGranted) {
                req.grant(req.resources)
            } else {
                req.deny()
            }
            pendingWebPermission = null
        }
    }

    private val qrLauncher = registerForActivityResult(ScanContract()) { result ->
        val contents = result.contents?.trim()
        if (!contents.isNullOrEmpty()) {
            connectToPairingUrl(contents)
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)

        binding = ActivityMainBinding.inflate(layoutInflater)
        setContentView(binding.root)

        setupWebView()
        setupButtons()
        requestBasePermissions()

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (binding.streamContainer.visibility == View.VISIBLE) {
                    disconnectToHome()
                } else {
                    finish()
                }
            }
        })
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun setupWebView() {
        val settings = binding.webView.settings
        settings.javaScriptEnabled = true
        settings.domStorageEnabled = true
        settings.mediaPlaybackRequiresUserGesture = false
        settings.allowContentAccess = true
        settings.cacheMode = WebSettings.LOAD_NO_CACHE

        binding.webView.webChromeClient = object : WebChromeClient() {
            override fun onPermissionRequest(request: PermissionRequest) {
                runOnUiThread {
                    val needsCam = request.resources.contains(PermissionRequest.RESOURCE_VIDEO_CAPTURE)
                    val needsMic = request.resources.contains(PermissionRequest.RESOURCE_AUDIO_CAPTURE)

                    val missing = mutableListOf<String>()
                    if (needsCam && !hasPermission(Manifest.permission.CAMERA)) {
                        missing.add(Manifest.permission.CAMERA)
                    }
                    if (needsMic && !hasPermission(Manifest.permission.RECORD_AUDIO)) {
                        missing.add(Manifest.permission.RECORD_AUDIO)
                    }

                    if (missing.isEmpty()) {
                        request.grant(request.resources)
                    } else {
                        pendingWebPermission = request
                        permissionLauncher.launch(missing.toTypedArray())
                    }
                }
            }
        }

        binding.webView.webViewClient = object : WebViewClient() {
            override fun onReceivedSslError(
                view: WebView?,
                handler: SslErrorHandler?,
                error: SslError?
            ) {
                val urlHost = runCatching { URI(error?.url ?: "").host }.getOrNull()
                // Only bypass self-signed TLS for the local private LAN IP explicitly paired by the user
                if (urlHost != null && urlHost == activePairHost && isPrivateLanHost(urlHost)) {
                    handler?.proceed()
                } else {
                    handler?.cancel()
                }
            }
        }
    }

    private fun setupButtons() {
        binding.btnScanQr.setOnClickListener {
            if (!hasPermission(Manifest.permission.CAMERA)) {
                permissionLauncher.launch(arrayOf(Manifest.permission.CAMERA, Manifest.permission.RECORD_AUDIO))
                Toast.makeText(this, "Allow camera permission to scan QR code", Toast.LENGTH_SHORT).show()
                return@setOnClickListener
            }

            val options = ScanOptions().apply {
                setDesiredBarcodeFormats(ScanOptions.QR_CODE)
                setPrompt("Scan the Pairing QR on your Windows WavCam app")
                setBeepEnabled(false)
                setOrientationLocked(true)
            }
            qrLauncher.launch(options)
        }

        binding.btnDisconnect.setOnClickListener {
            disconnectToHome()
        }

        binding.btnManualConnect.setOnClickListener {
            val raw = binding.inputPairingUrl.text?.toString()?.trim().orEmpty()
            if (raw.isEmpty()) {
                Toast.makeText(this, "Enter the WavCam pairing URL from your PC", Toast.LENGTH_SHORT).show()
                return@setOnClickListener
            }
            connectToPairingUrl(raw)
        }
    }

    private fun connectToPairingUrl(url: String) {
        val parsed = runCatching { URI(url) }.getOrNull()
        val host = parsed?.host
        val scheme = parsed?.scheme?.lowercase()

        if (host.isNullOrEmpty() || (scheme != "https" && scheme != "http")) {
            Toast.makeText(this, "Invalid WavCam pairing QR code", Toast.LENGTH_SHORT).show()
            return
        }

        if (!isPrivateLanHost(host)) {
            Toast.makeText(this, "Only local Wi-Fi / Hotspot addresses are allowed", Toast.LENGTH_LONG).show()
            return
        }

        activePairHost = host
        getSharedPreferences("wavcam_prefs", MODE_PRIVATE)
            .edit()
            .putString("last_host", host)
            .apply()

        binding.homeContainer.visibility = View.GONE
        binding.streamContainer.visibility = View.VISIBLE
        binding.webView.loadUrl(url)

        StreamForegroundService.start(this)
    }

    private fun disconnectToHome() {
        StreamForegroundService.stop(this)
        binding.webView.stopLoading()
        binding.webView.loadUrl("about:blank")
        binding.streamContainer.visibility = View.GONE
        binding.homeContainer.visibility = View.VISIBLE
        activePairHost = null
    }

    private fun requestBasePermissions() {
        val toRequest = mutableListOf<String>()
        if (!hasPermission(Manifest.permission.CAMERA)) {
            toRequest.add(Manifest.permission.CAMERA)
        }
        if (!hasPermission(Manifest.permission.RECORD_AUDIO)) {
            toRequest.add(Manifest.permission.RECORD_AUDIO)
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
            !hasPermission(Manifest.permission.POST_NOTIFICATIONS)
        ) {
            toRequest.add(Manifest.permission.POST_NOTIFICATIONS)
        }
        if (toRequest.isNotEmpty()) {
            permissionLauncher.launch(toRequest.toTypedArray())
        }
    }

    private fun hasPermission(permission: String): Boolean {
        return ContextCompat.checkSelfPermission(this, permission) == PackageManager.PERMISSION_GRANTED
    }

    private fun isPrivateLanHost(host: String): Boolean {
        if (host == "localhost" || host == "127.0.0.1") return true
        val parts = host.split(".")
        if (parts.size != 4) return false
        val a = parts[0].toIntOrNull() ?: return false
        val b = parts[1].toIntOrNull() ?: return false
        val c = parts[2].toIntOrNull() ?: return false
        val d = parts[3].toIntOrNull() ?: return false
        if (listOf(a, b, c, d).any { it < 0 || it > 255 }) return false
        return a == 10 || (a == 192 && b == 168) || (a == 172 && b in 16..31)
    }

    override fun onDestroy() {
        StreamForegroundService.stop(this)
        binding.webView.destroy()
        super.onDestroy()
    }
}
