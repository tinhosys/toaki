package br.net.toaki.app

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.app.PendingIntent
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.nfc.NdefMessage
import android.nfc.NdefRecord
import android.nfc.NfcAdapter
import android.nfc.Tag
import android.nfc.tech.Ndef
import android.nfc.tech.NdefFormatable
import android.os.Build
import android.os.Bundle
import android.provider.MediaStore
import android.webkit.GeolocationPermissions
import android.webkit.JavascriptInterface
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.biometric.BiometricManager
import androidx.biometric.BiometricPrompt
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat
import androidx.core.content.FileProvider
import org.json.JSONObject
import java.io.File

class MainActivity : AppCompatActivity() {

    private lateinit var webView: WebView
    private var nfcAdapter: NfcAdapter? = null
    private var pendingIntent: PendingIntent? = null

    private var nfcMode: String = "SCAN" // SCAN, WRITE, RESET
    private var pendingWriteUrl: String = ""

    private var filePathCallback: ValueCallback<Array<Uri>>? = null
    private var cameraPhotoUri: Uri? = null

    private val fileChooserLauncher =
        registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { result ->
            val cb = filePathCallback ?: return@registerForActivityResult
            filePathCallback = null

            if (result.resultCode != Activity.RESULT_OK) {
                cb.onReceiveValue(null)
                return@registerForActivityResult
            }

            val dataUri = result.data?.data
            if (dataUri != null) {
                cb.onReceiveValue(arrayOf(dataUri))
            } else if (cameraPhotoUri != null) {
                cb.onReceiveValue(arrayOf(cameraPhotoUri!!))
            } else {
                cb.onReceiveValue(null)
            }
        }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        requestRuntimePermissions()

        nfcAdapter = NfcAdapter.getDefaultAdapter(this)
        val flags = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            PendingIntent.FLAG_MUTABLE
        } else {
            0
        }
        pendingIntent = PendingIntent.getActivity(
            this,
            0,
            Intent(this, javaClass).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP),
            flags
        )

        webView = WebView(this).apply {
            settings.javaScriptEnabled = true
            settings.domStorageEnabled = true
            settings.databaseEnabled = true
            settings.allowFileAccess = true
            settings.mediaPlaybackRequiresUserGesture = false
            settings.setGeolocationEnabled(true)

            addJavascriptInterface(AndroidNfcBridge(), "ToAkiAndroidNFC")
            addJavascriptInterface(AndroidBiometricBridge(), "ToAkiAndroidBiometric")

            webViewClient = object : WebViewClient() {
                override fun shouldOverrideUrlLoading(
                    view: WebView?,
                    request: WebResourceRequest?
                ): Boolean {
                    val uri = request?.url ?: return false
                    val host = uri.host ?: ""
                    if (host.endsWith("toaki.net.br") || host.endsWith("github.io")) {
                        return false
                    }
                    // Abre WhatsApp, tel:, mailto:, Google Maps e redes sociais nos apps nativos
                    return try {
                        startActivity(Intent(Intent.ACTION_VIEW, uri))
                        true
                    } catch (_: Exception) {
                        false
                    }
                }
            }

            webChromeClient = object : WebChromeClient() {
                override fun onGeolocationPermissionsShowPrompt(
                    origin: String?,
                    callback: GeolocationPermissions.Callback?
                ) {
                    callback?.invoke(origin, true, false)
                }

                override fun onShowFileChooser(
                    webView: WebView?,
                    filePathCallback: ValueCallback<Array<Uri>>?,
                    fileChooserParams: FileChooserParams?
                ): Boolean {
                    this@MainActivity.filePathCallback?.onReceiveValue(null)
                    this@MainActivity.filePathCallback = filePathCallback

                    val cameraIntent = createCameraIntent()
                    val galleryIntent = Intent(Intent.ACTION_GET_CONTENT).apply {
                        addCategory(Intent.CATEGORY_OPENABLE)
                        type = "image/*"
                    }

                    val isCapture = fileChooserParams?.isCaptureEnabled == true
                    val launchIntent = if (isCapture && cameraIntent != null) {
                        cameraIntent
                    } else {
                        Intent(Intent.ACTION_CHOOSER).apply {
                            putExtra(Intent.EXTRA_INTENT, galleryIntent)
                            putExtra(Intent.EXTRA_TITLE, "Escolher ou tirar foto")
                            if (cameraIntent != null) {
                                putExtra(Intent.EXTRA_INITIAL_INTENTS, arrayOf(cameraIntent))
                            }
                        }
                    }

                    fileChooserLauncher.launch(launchIntent)
                    return true
                }
            }
        }

        setContentView(webView)
        webView.loadUrl("https://toaki.net.br")
    }

    private fun createCameraIntent(): Intent? {
        return try {
            val dir = File(cacheDir, "photos").apply { mkdirs() }
            val file = File(dir, "toaki_${System.currentTimeMillis()}.jpg")
            cameraPhotoUri = FileProvider.getUriForFile(
                this,
                "${packageName}.fileprovider",
                file
            )
            Intent(MediaStore.ACTION_IMAGE_CAPTURE).apply {
                putExtra(MediaStore.EXTRA_OUTPUT, cameraPhotoUri)
                addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION)
            }
        } catch (_: Exception) {
            null
        }
    }

    private fun requestRuntimePermissions() {
        val perms = mutableListOf<String>()
        if (ContextCompat.checkSelfPermission(this, Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) {
            perms.add(Manifest.permission.CAMERA)
        }
        if (ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_FINE_LOCATION) != PackageManager.PERMISSION_GRANTED) {
            perms.add(Manifest.permission.ACCESS_FINE_LOCATION)
        }
        if (perms.isNotEmpty()) {
            ActivityCompat.requestPermissions(this, perms.toTypedArray(), 101)
        }
    }

    override fun onResume() {
        super.onResume()
        nfcAdapter?.enableForegroundDispatch(this, pendingIntent, null, null)
    }

    override fun onPause() {
        super.onPause()
        nfcAdapter?.disableForegroundDispatch(this)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        val tag: Tag? = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            intent.getParcelableExtra(NfcAdapter.EXTRA_TAG, Tag::class.java)
        } else {
            @Suppress("DEPRECATION")
            intent.getParcelableExtra(NfcAdapter.EXTRA_TAG)
        }
        if (tag != null) {
            handleNfcTag(tag)
        }
    }

    private fun handleNfcTag(tag: Tag) {
        val chipId = tag.id.joinToString(":") { "%02X".format(it) }

        when (nfcMode) {
            "WRITE" -> {
                val ok = writeNdefMessage(tag, NdefMessage(arrayOf(NdefRecord.createUri(pendingWriteUrl))))
                nfcMode = "SCAN"
                notifyJsResult(ok, if (ok) "✅ Link gravado na tag NFC ($chipId)!" else "Erro ao gravar na tag NFC.")
            }
            "RESET" -> {
                val emptyRecord = NdefRecord(NdefRecord.TNF_EMPTY, ByteArray(0), ByteArray(0), ByteArray(0))
                val ok = writeNdefMessage(tag, NdefMessage(arrayOf(emptyRecord)))
                nfcMode = "SCAN"
                notifyJsResult(ok, if (ok) "✅ Chip NFC ($chipId) zerado com sucesso!" else "Aproxime novamente para zerar o chip.")
            }
            else -> {
                val hasData = checkTagHasNdefData(tag)
                val safeId = JSONObject.quote(chipId)
                runOnUiThread {
                    webView.evaluateJavascript("window.__onAndroidNfcScanned && window.__onAndroidNfcScanned($safeId, $hasData);", null)
                }
            }
        }
    }

    private fun checkTagHasNdefData(tag: Tag): Boolean {
        return try {
            val ndef = Ndef.get(tag) ?: return false
            ndef.connect()
            val msg = ndef.ndefMessage
            ndef.close()
            if (msg == null || msg.records.isEmpty()) return false
            msg.records.any { it.tnf != NdefRecord.TNF_EMPTY && it.payload.isNotEmpty() }
        } catch (_: Exception) {
            false
        }
    }

    private fun writeNdefMessage(tag: Tag, message: NdefMessage): Boolean {
        return try {
            val ndef = Ndef.get(tag)
            if (ndef != null) {
                ndef.connect()
                if (!ndef.isWritable) {
                    ndef.close()
                    return false
                }
                ndef.writeNdefMessage(message)
                ndef.close()
                true
            } else {
                val formatable = NdefFormatable.get(tag) ?: return false
                formatable.connect()
                formatable.format(message)
                formatable.close()
                true
            }
        } catch (_: Exception) {
            false
        }
    }

    private fun notifyJsResult(ok: Boolean, msg: String) {
        val safeMsg = JSONObject.quote(msg)
        runOnUiThread {
            webView.evaluateJavascript("window.__onAndroidNfcResult && window.__onAndroidNfcResult($ok, $safeMsg);", null)
        }
    }

    @Deprecated("Deprecated in Java")
    override fun onBackPressed() {
        if (webView.canGoBack()) {
            webView.goBack()
        } else {
            super.onBackPressed()
        }
    }

    inner class AndroidNfcBridge {
        @JavascriptInterface
        fun startScan() {
            nfcMode = "SCAN"
        }

        @JavascriptInterface
        fun writeUrl(url: String) {
            pendingWriteUrl = url
            nfcMode = "WRITE"
        }

        @JavascriptInterface
        fun resetTag() {
            nfcMode = "RESET"
        }
    }

    inner class AndroidBiometricBridge {
        @JavascriptInterface
        fun isAvailable(): Boolean {
            val bm = BiometricManager.from(this@MainActivity)
            val res = bm.canAuthenticate(
                BiometricManager.Authenticators.BIOMETRIC_STRONG or
                    BiometricManager.Authenticators.BIOMETRIC_WEAK
            )
            return res == BiometricManager.BIOMETRIC_SUCCESS
        }

        @JavascriptInterface
        fun authenticate(title: String?, subtitle: String?) {
            runOnUiThread {
                val executor = ContextCompat.getMainExecutor(this@MainActivity)
                val prompt = BiometricPrompt(
                    this@MainActivity,
                    executor,
                    object : BiometricPrompt.AuthenticationCallback() {
                        override fun onAuthenticationSucceeded(result: BiometricPrompt.AuthenticationResult) {
                            super.onAuthenticationSucceeded(result)
                            webView.evaluateJavascript(
                                "window.__onAndroidBiometricResult && window.__onAndroidBiometricResult(true, '');",
                                null
                            )
                        }

                        override fun onAuthenticationError(errorCode: Int, errString: CharSequence) {
                            super.onAuthenticationError(errorCode, errString)
                            val safe = JSONObject.quote(errString.toString())
                            webView.evaluateJavascript(
                                "window.__onAndroidBiometricResult && window.__onAndroidBiometricResult(false, $safe);",
                                null
                            )
                        }

                        override fun onAuthenticationFailed() {
                            super.onAuthenticationFailed()
                        }
                    }
                )

                val info = BiometricPrompt.PromptInfo.Builder()
                    .setTitle(title ?: "Acesso TôAki NFC")
                    .setSubtitle(subtitle ?: "Use sua digital ou reconhecimento facial")
                    .setNegativeButtonText("Usar senha")
                    .setAllowedAuthenticators(
                        BiometricManager.Authenticators.BIOMETRIC_STRONG or
                            BiometricManager.Authenticators.BIOMETRIC_WEAK
                    )
                    .build()

                prompt.authenticate(info)
            }
        }
    }
}
