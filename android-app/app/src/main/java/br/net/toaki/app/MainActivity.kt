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
import android.nfc.tech.NfcA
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
import java.nio.charset.StandardCharsets
import java.security.MessageDigest

class MainActivity : AppCompatActivity() {

    private lateinit var webView: WebView
    private var nfcAdapter: NfcAdapter? = null
    private var pendingIntent: PendingIntent? = null

    private var nfcMode: String = "SCAN" // SCAN, WRITE, RESET
    private var pendingWriteUrl: String = ""
    private var pendingPassword: String = ""
    private var pendingProtectChip: Boolean = false
    private var pendingExpectedChipId: String = ""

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

    // ============================================================
    // MOTOR NFC ESTILO NFC TOOLS (NTAG213 / NTAG215 / NTAG216)
    // ============================================================

    private data class NtagSpec(
        val model: String,
        val cfg0Page: Int, // AUTH0
        val cfg1Page: Int, // ACCESS
        val pwdPage: Int,  // PWD (4 bytes)
        val packPage: Int  // PACK (2 bytes)
    )

    private fun derivePwdBytes(password: String): ByteArray {
        val digest = MessageDigest.getInstance("SHA-256")
            .digest("toaki-ntag:$password".toByteArray(StandardCharsets.UTF_8))
        return digest.copyOfRange(0, 4)
    }

    private fun detectNtagSpec(nfcA: NfcA): NtagSpec? {
        return try {
            val ver = nfcA.transceive(byteArrayOf(0x60))
            if (ver != null && ver.size >= 7) {
                when (ver[6].toInt() and 0xFF) {
                    0x0F -> NtagSpec("NTAG213", 0x29, 0x2A, 0x2B, 0x2C)
                    0x11 -> NtagSpec("NTAG215", 0x83, 0x84, 0x85, 0x86)
                    0x13 -> NtagSpec("NTAG216", 0xE3, 0xE4, 0xE5, 0xE6)
                    else -> null
                }
            } else null
        } catch (_: Exception) {
            null
        }
    }

    private fun ntagAuth(nfcA: NfcA, password: String): Boolean {
        if (password.isEmpty()) return false
        return try {
            val pwd = derivePwdBytes(password)
            val resp = nfcA.transceive(byteArrayOf(0x1B, pwd[0], pwd[1], pwd[2], pwd[3]))
            resp != null && resp.size >= 2
        } catch (_: Exception) {
            false
        }
    }

    private fun isNtagPasswordProtected(tag: Tag): Pair<String, Boolean> {
        val nfcA = NfcA.get(tag) ?: return Pair("Desconhecido", false)
        return try {
            nfcA.connect()
            val spec = detectNtagSpec(nfcA)
            var protected = false
            if (spec != null) {
                val cfg = nfcA.transceive(byteArrayOf(0x30, spec.cfg0Page.toByte()))
                if (cfg != null && cfg.size >= 4) {
                    val auth0 = cfg[3].toInt() and 0xFF
                    protected = auth0 < 0xFF
                }
            }
            nfcA.close()
            Pair(spec?.model ?: "ISO 14443-3A", protected)
        } catch (_: Exception) {
            try { nfcA.close() } catch (_: Exception) {}
            Pair("ISO 14443-3A", false)
        }
    }

    /**
     * Aplica proteção de escrita por senha em HARDWARE (leitura continua livre!)
     */
    private fun applyNtagWritePassword(tag: Tag, password: String): Boolean {
        if (password.isEmpty()) return false
        val nfcA = NfcA.get(tag) ?: return false
        return try {
            nfcA.connect()
            val spec = detectNtagSpec(nfcA) ?: run {
                nfcA.close()
                return false
            }
            val pwd = derivePwdBytes(password)
            // 1. Grava PWD (4 bytes)
            nfcA.transceive(byteArrayOf(0xA2.toByte(), spec.pwdPage.toByte(), pwd[0], pwd[1], pwd[2], pwd[3]))
            // 2. Grava PACK (2 bytes: 'T', 'A' + 0x00, 0x00)
            nfcA.transceive(byteArrayOf(0xA2.toByte(), spec.packPage.toByte(), 0x54, 0x41, 0x00, 0x00))
            // 3. Lê página cfg1 (ACCESS) e garante PROT=0 (leitura livre, escrita protegida)
            val cfg1 = nfcA.transceive(byteArrayOf(0x30, spec.cfg1Page.toByte()))
            val accessByte = if (cfg1 != null && cfg1.isNotEmpty()) (cfg1[0].toInt() and 0x7F).toByte() else 0x00
            nfcA.transceive(byteArrayOf(0xA2.toByte(), spec.cfg1Page.toByte(), accessByte, 0x00, 0x00, 0x00))
            // 4. Lê página cfg0 e seta AUTH0 = 0x04 (protege gravação a partir da página 4)
            val cfg0 = nfcA.transceive(byteArrayOf(0x30, spec.cfg0Page.toByte()))
            val b0 = if (cfg0 != null && cfg0.size >= 3) cfg0[0] else 0x04
            val b1 = if (cfg0 != null && cfg0.size >= 3) cfg0[1] else 0x00
            val b2 = if (cfg0 != null && cfg0.size >= 3) cfg0[2] else 0x00
            nfcA.transceive(byteArrayOf(0xA2.toByte(), spec.cfg0Page.toByte(), b0, b1, b2, 0x04))
            nfcA.close()
            true
        } catch (_: Exception) {
            try { nfcA.close() } catch (_: Exception) {}
            false
        }
    }

    /**
     * Remove proteção de senha do chip NTAG autenticando antes com a senha da tag
     */
    private fun removeNtagWritePassword(tag: Tag, password: String): Boolean {
        val nfcA = NfcA.get(tag) ?: return true
        return try {
            nfcA.connect()
            val spec = detectNtagSpec(nfcA) ?: run {
                nfcA.close()
                return true
            }
            val cfg0 = nfcA.transceive(byteArrayOf(0x30, spec.cfg0Page.toByte()))
            val auth0 = if (cfg0 != null && cfg0.size >= 4) cfg0[3].toInt() and 0xFF else 0xFF
            if (auth0 < 0xFF) {
                if (!ntagAuth(nfcA, password)) {
                    nfcA.close()
                    return false
                }
                val b0 = cfg0[0]
                val b1 = cfg0[1]
                val b2 = cfg0[2]
                // AUTH0 = 0xFF desativa proteção de senha
                nfcA.transceive(byteArrayOf(0xA2.toByte(), spec.cfg0Page.toByte(), b0, b1, b2, 0xFF.toByte()))
            }
            nfcA.close()
            true
        } catch (_: Exception) {
            try { nfcA.close() } catch (_: Exception) {}
            false
        }
    }

    private fun handleNfcTag(tag: Tag) {
        val chipId = tag.id.joinToString(":") { "%02X".format(it) }

        when (nfcMode) {
            "WRITE" -> {
                if (pendingExpectedChipId.isNotEmpty() && !chipId.equals(pendingExpectedChipId, ignoreCase = true)) {
                    notifyJsResult(false, "⚠️ Chip diferente! Esperado: $pendingExpectedChipId, lido: $chipId. Aproxime a tag correta.")
                    return
                }
                // Se já estava protegido com a mesma senha, destrava antes de gravar
                if (pendingPassword.isNotEmpty()) {
                    removeNtagWritePassword(tag, pendingPassword)
                }
                val cleanUrl = if (pendingWriteUrl.startsWith("http://") || pendingWriteUrl.startsWith("https://")) {
                    pendingWriteUrl
                } else {
                    "https://$pendingWriteUrl"
                }
                val uriRecord = NdefRecord.createUri(cleanUrl)
                val (okWrite, writeErr) = writeNdefMessageDetailed(tag, NdefMessage(arrayOf(uriRecord)))
                var protectedOk = false
                if (okWrite && pendingProtectChip && pendingPassword.isNotEmpty()) {
                    protectedOk = applyNtagWritePassword(tag, pendingPassword)
                }
                nfcMode = "SCAN"
                pendingExpectedChipId = ""
                val msg = when {
                    okWrite && protectedOk -> "✅ Gravado! Link $cleanUrl associado e protegido no chip $chipId!"
                    okWrite -> "✅ Gravado! Link $cleanUrl gravado no chip $chipId! Já pode testar aproximando qualquer celular."
                    else -> "❌ Falha ao gravar no chip $chipId ($writeErr). Encoste firme e tente novamente."
                }
                notifyJsWriteDone(okWrite, msg, chipId)
            }
            "RESET" -> {
                val unlocked = removeNtagWritePassword(tag, pendingPassword)
                if (!unlocked) {
                    nfcMode = "SCAN"
                    notifyJsResult(false, "🔒 Senha do chip NFC incorreta! Não foi possível destravar a tag.")
                    return
                }
                val emptyRecord = NdefRecord(NdefRecord.TNF_EMPTY, ByteArray(0), ByteArray(0), ByteArray(0))
                val ok = writeNdefMessage(tag, NdefMessage(arrayOf(emptyRecord)))
                nfcMode = "SCAN"
                notifyJsResult(ok, if (ok) "✅ Chip NFC ($chipId) destravado e zerado com sucesso!" else "Aproxime novamente para zerar o chip.")
            }
            else -> {
                val info = inspectTagFull(tag, chipId)
                val safeJson = JSONObject.quote(info.toString())
                val safeId = JSONObject.quote(chipId)
                val hasData = info.optBoolean("hasData", false)
                runOnUiThread {
                    webView.evaluateJavascript(
                        "window.__onAndroidNfcScanned && window.__onAndroidNfcScanned($safeId, $hasData, JSON.parse($safeJson));",
                        null
                    )
                }
            }
        }
    }

    private fun inspectTagFull(tag: Tag, chipId: String): JSONObject {
        val (model, pwdProtected) = isNtagPasswordProtected(tag)
        val techs = tag.techList.joinToString(", ") { it.substringAfterLast('.') }
        var maxSize = 0
        var usedSize = 0
        var writable = true
        var recordText = ""
        var hasData = false

        try {
            val ndef = Ndef.get(tag)
            if (ndef != null) {
                ndef.connect()
                maxSize = ndef.maxSize
                writable = ndef.isWritable
                val msg = ndef.ndefMessage
                if (msg != null && msg.records.isNotEmpty()) {
                    usedSize = msg.toByteArray().size
                    val valid = msg.records.filter { it.tnf != NdefRecord.TNF_EMPTY && it.payload.isNotEmpty() }
                    hasData = valid.isNotEmpty()
                    if (valid.isNotEmpty()) {
                        val rec = valid[0]
                        recordText = rec.toUri()?.toString()
                            ?: String(rec.payload, StandardCharsets.UTF_8).trim()
                    }
                }
                ndef.close()
            }
        } catch (_: Exception) {
            // ignora erro parcial de leitura
        }

        return JSONObject().apply {
            put("chipId", chipId)
            put("model", model)
            put("techs", techs)
            put("maxSize", maxSize)
            put("usedSize", usedSize)
            put("writable", writable)
            put("passwordProtected", pwdProtected)
            put("recordText", recordText)
            put("hasData", hasData)
        }
    }

    private fun writeNdefMessageDetailed(tag: Tag, message: NdefMessage): Pair<Boolean, String> {
        return try {
            val ndef = Ndef.get(tag)
            if (ndef != null) {
                ndef.connect()
                if (!ndef.isWritable) {
                    ndef.close()
                    return Pair(false, "Tag somente leitura")
                }
                val size = message.toByteArray().size
                if (ndef.maxSize > 0 && size > ndef.maxSize) {
                    ndef.close()
                    return Pair(false, "Link maior que a memória da tag ($size > ${ndef.maxSize} bytes)")
                }
                ndef.writeNdefMessage(message)
                ndef.close()
                Pair(true, "")
            } else {
                val formatable = NdefFormatable.get(tag)
                    ?: return Pair(false, "Chip não suporta NDEF")
                formatable.connect()
                formatable.format(message)
                formatable.close()
                Pair(true, "")
            }
        } catch (e: Exception) {
            Pair(false, e.message ?: "Erro de comunicação NFC")
        }
    }

    private fun writeNdefMessage(tag: Tag, message: NdefMessage): Boolean {
        return writeNdefMessageDetailed(tag, message).first
    }

    private fun notifyJsResult(ok: Boolean, msg: String) {
        val safeMsg = JSONObject.quote(msg)
        runOnUiThread {
            webView.evaluateJavascript("window.__onAndroidNfcResult && window.__onAndroidNfcResult($ok, $safeMsg);", null)
        }
    }

    private fun notifyJsWriteDone(ok: Boolean, msg: String, chipId: String) {
        val safeMsg = JSONObject.quote(msg)
        val safeChip = JSONObject.quote(chipId)
        runOnUiThread {
            webView.evaluateJavascript(
                "window.__onAndroidNfcWriteDone && window.__onAndroidNfcWriteDone($ok, $safeMsg, $safeChip); window.__onAndroidNfcResult && window.__onAndroidNfcResult($ok, $safeMsg);",
                null
            )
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
            pendingPassword = ""
            pendingProtectChip = false
            nfcMode = "WRITE"
        }

        @JavascriptInterface
        fun writeUrlWithPassword(url: String, password: String, protectChip: Boolean) {
            pendingWriteUrl = url
            pendingPassword = password
            pendingProtectChip = protectChip
            pendingExpectedChipId = ""
            nfcMode = "WRITE"
        }

        @JavascriptInterface
        fun writeUrlForChip(url: String, expectedChipId: String, password: String, protectChip: Boolean) {
            pendingWriteUrl = url
            pendingExpectedChipId = expectedChipId
            pendingPassword = password
            pendingProtectChip = protectChip
            nfcMode = "WRITE"
        }

        @JavascriptInterface
        fun resetTag() {
            pendingPassword = ""
            nfcMode = "RESET"
        }

        @JavascriptInterface
        fun resetTagWithPassword(password: String) {
            pendingPassword = password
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
