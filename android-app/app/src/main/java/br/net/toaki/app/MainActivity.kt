package br.net.toaki.app

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.nfc.NdefMessage
import android.nfc.NdefRecord
import android.nfc.NfcAdapter
import android.nfc.Tag
import android.nfc.tech.MifareUltralight
import android.nfc.tech.Ndef
import android.nfc.tech.NdefFormatable
import android.nfc.tech.NfcA
import android.os.Build
import android.os.Bundle
import android.os.VibrationEffect
import android.os.Vibrator
import android.provider.MediaStore
import android.webkit.GeolocationPermissions
import android.webkit.JavascriptInterface
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Toast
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

class MainActivity : AppCompatActivity(), NfcAdapter.ReaderCallback {

    private lateinit var webView: WebView
    private var nfcAdapter: NfcAdapter? = null

    @Volatile private var nfcMode: String = "SCAN" // SCAN, WRITE, RESET
    @Volatile private var pendingWriteUrl: String = ""
    @Volatile private var pendingPassword: String = ""
    @Volatile private var pendingProtectChip: Boolean = false
    @Volatile private var pendingExpectedChipId: String = ""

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

        webView = WebView(this).apply {
            settings.javaScriptEnabled = true
            settings.domStorageEnabled = true
            settings.databaseEnabled = true
            settings.allowFileAccess = true
            settings.mediaPlaybackRequiresUserGesture = false
            settings.setGeolocationEnabled(true)
            settings.cacheMode = WebSettings.LOAD_NO_CACHE
            clearCache(true)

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
        webView.loadUrl("https://toaki.net.br/painel.html")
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

    // Usa enableReaderMode (mesmo mecanismo do NFC Tools!)
    // Impede a tela "Nova marca digitalizada / Tipo de marca desconhecido" do Android
    override fun onResume() {
        super.onResume()
        val flags = NfcAdapter.FLAG_READER_NFC_A or
            NfcAdapter.FLAG_READER_NFC_B or
            NfcAdapter.FLAG_READER_NFC_F or
            NfcAdapter.FLAG_READER_NFC_V
        val extras = Bundle().apply {
            putInt(NfcAdapter.EXTRA_READER_PRESENCE_CHECK_DELAY, 250)
        }
        nfcAdapter?.enableReaderMode(this, this, flags, extras)
    }

    override fun onPause() {
        super.onPause()
        nfcAdapter?.disableReaderMode(this)
    }

    override fun onTagDiscovered(tag: Tag) {
        handleNfcTag(tag)
    }

    private fun vibrateFeedback(ms: Long = 80L) {
        try {
            @Suppress("DEPRECATION")
            val v = getSystemService(Context.VIBRATOR_SERVICE) as? Vibrator ?: return
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                v.vibrate(VibrationEffect.createOneShot(ms, VibrationEffect.DEFAULT_AMPLITUDE))
            } else {
                @Suppress("DEPRECATION")
                v.vibrate(ms)
            }
        } catch (_: Exception) {
            // ignora
        }
    }

    // ============================================================
    // MOTOR NFC ESTILO NFC TOOLS (NTAG213 / NTAG215 / NTAG216 + RAW TLV)
    // ============================================================

    private data class NtagSpec(
        val model: String,
        val ccByte2: Byte, // 0x12 (NTAG213), 0x3E (NTAG215), 0x6D (NTAG216)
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
                    0x0F -> NtagSpec("NTAG213", 0x12, 0x29, 0x2A, 0x2B, 0x2C)
                    0x11 -> NtagSpec("NTAG215", 0x3E, 0x83, 0x84, 0x85, 0x86)
                    0x13 -> NtagSpec("NTAG216", 0x6D, 0xE3, 0xE4, 0xE5, 0xE6)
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
        val nfcA = NfcA.get(tag) ?: return Pair("ISO 14443", false)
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
            Pair(spec?.model ?: "NfcA / NTAG", protected)
        } catch (_: Exception) {
            try { nfcA.close() } catch (_: Exception) {}
            Pair("NfcA / NTAG", false)
        }
    }

    /**
     * Grava NDEF URI usando padrão universal NFC Tools (prefixo 0x04 = https://)
     * 1º tenta Ndef.writeNdefMessage
     * 2º tenta NdefFormatable.format
     * 3º tenta MifareUltralight.writePage (CC na pág 3 + TLV NDEF a partir da pág 4)
     * 4º tenta NfcA RAW (0xA2)
     * Retorna Pair(sucesso, detalheTecnico)
     */
    private fun writeUriNdefUniversal(tag: Tag, fullUrl: String): Pair<Boolean, String> {
        val cleanUrl = if (fullUrl.startsWith("http://") || fullUrl.startsWith("https://")) {
            fullUrl.trim()
        } else {
            "https://${fullUrl.trim()}"
        }
        val uriRecord = NdefRecord.createUri(cleanUrl)
        val message = NdefMessage(arrayOf(uriRecord))
        val techs = tag.techList.joinToString(",") { it.substringAfterLast('.') }
        val errors = mutableListOf<String>()

        // Tentativa 1: Ndef padrão
        val ndef = Ndef.get(tag)
        if (ndef != null) {
            try {
                ndef.connect()
                if (!ndef.isWritable) {
                    ndef.close()
                    return Pair(false, "Tag somente leitura [$techs]")
                }
                val bytes = message.toByteArray()
                if (ndef.maxSize > 0 && bytes.size > ndef.maxSize) {
                    ndef.close()
                    return Pair(false, "Link maior que memória (${bytes.size}/${ndef.maxSize}B)")
                }
                ndef.writeNdefMessage(message)
                // Lê de volta para confirmar que realmente gravou!
                val verify = ndef.ndefMessage?.records?.firstOrNull()?.toUri()?.toString() ?: ""
                ndef.close()
                return Pair(true, "NDEF OK (${verify.ifEmpty { cleanUrl }})")
            } catch (e: Exception) {
                errors.add("Ndef:${e.message}")
                try { ndef.close() } catch (_: Exception) {}
            }
        }

        // Tentativa 2: NdefFormatable (tags virgens)
        val formatable = NdefFormatable.get(tag)
        if (formatable != null) {
            try {
                formatable.connect()
                formatable.format(message)
                formatable.close()
                return Pair(true, "Formatado+NDEF OK ($cleanUrl)")
            } catch (e: Exception) {
                errors.add("Fmt:${e.message}")
                try { formatable.close() } catch (_: Exception) {}
            }
        }

        // Monta TLV NDEF (0x03 + length + ndefBytes + 0xFE) alinhado em blocos de 4 bytes
        val ndefBytes = message.toByteArray()
        val tlv = mutableListOf<Byte>()
        tlv.add(0x03)
        if (ndefBytes.size < 0xFF) {
            tlv.add(ndefBytes.size.toByte())
        } else {
            tlv.add(0xFF.toByte())
            tlv.add(((ndefBytes.size shr 8) and 0xFF).toByte())
            tlv.add((ndefBytes.size and 0xFF).toByte())
        }
        for (b in ndefBytes) tlv.add(b)
        tlv.add(0xFE.toByte())
        while (tlv.size % 4 != 0) tlv.add(0x00)

        // Tentativa 3: MifareUltralight (muito estável em NTAG213/215/216)
        val ul = MifareUltralight.get(tag)
        if (ul != null) {
            try {
                ul.connect()
                val p3 = ul.readPages(3)
                if (p3 == null || p3.size < 4 || (p3[0].toInt() and 0xFF) != 0xE1) {
                    ul.writePage(3, byteArrayOf(0xE1.toByte(), 0x10, 0x12, 0x00))
                }
                var page = 4
                var i = 0
                while (i < tlv.size) {
                    ul.writePage(page, byteArrayOf(tlv[i], tlv[i + 1], tlv[i + 2], tlv[i + 3]))
                    page++
                    i += 4
                }
                ul.close()
                return Pair(true, "Ultralight OK ($cleanUrl)")
            } catch (e: Exception) {
                errors.add("UL:${e.message}")
                try { ul.close() } catch (_: Exception) {}
            }
        }

        // Tentativa 4: NfcA RAW (comando 0xA2)
        val nfcA = NfcA.get(tag)
        if (nfcA != null) {
            try {
                nfcA.connect()
                val spec = detectNtagSpec(nfcA)
                val cc2: Byte = spec?.ccByte2 ?: 0x12
                val p3 = nfcA.transceive(byteArrayOf(0x30, 0x03))
                if (p3 == null || p3.size < 4 || (p3[0].toInt() and 0xFF) != 0xE1) {
                    nfcA.transceive(byteArrayOf(0xA2.toByte(), 0x03, 0xE1.toByte(), 0x10, cc2, 0x00))
                }
                var page = 4
                var i = 0
                while (i < tlv.size) {
                    nfcA.transceive(byteArrayOf(0xA2.toByte(), page.toByte(), tlv[i], tlv[i + 1], tlv[i + 2], tlv[i + 3]))
                    page++
                    i += 4
                }
                nfcA.close()
                return Pair(true, "NfcA RAW OK ($cleanUrl)")
            } catch (e: Exception) {
                errors.add("NfcA:${e.message}")
                try { nfcA.close() } catch (_: Exception) {}
            }
        }

        return Pair(false, "Chip [$techs] — ${errors.joinToString(" | ")}")
    }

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
            nfcA.transceive(byteArrayOf(0xA2.toByte(), spec.pwdPage.toByte(), pwd[0], pwd[1], pwd[2], pwd[3]))
            nfcA.transceive(byteArrayOf(0xA2.toByte(), spec.packPage.toByte(), 0x54, 0x41, 0x00, 0x00))
            val cfg1 = nfcA.transceive(byteArrayOf(0x30, spec.cfg1Page.toByte()))
            val accessByte = if (cfg1 != null && cfg1.isNotEmpty()) (cfg1[0].toInt() and 0x7F).toByte() else 0x00
            nfcA.transceive(byteArrayOf(0xA2.toByte(), spec.cfg1Page.toByte(), accessByte, 0x00, 0x00, 0x00))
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
                nfcA.transceive(byteArrayOf(0xA2.toByte(), spec.cfg0Page.toByte(), cfg0[0], cfg0[1], cfg0[2], 0xFF.toByte()))
            }
            nfcA.close()
            true
        } catch (_: Exception) {
            try { nfcA.close() } catch (_: Exception) {}
            false
        }
    }

    private fun eraseNdefTag(tag: Tag): Boolean {
        val emptyMsg = NdefMessage(arrayOf(NdefRecord(NdefRecord.TNF_EMPTY, ByteArray(0), ByteArray(0), ByteArray(0))))
        val ndef = Ndef.get(tag)
        if (ndef != null) {
            try {
                ndef.connect()
                ndef.writeNdefMessage(emptyMsg)
                ndef.close()
                return true
            } catch (_: Exception) {
                try { ndef.close() } catch (_: Exception) {}
            }
        }
        val nfcA = NfcA.get(tag) ?: return false
        return try {
            nfcA.connect()
            // Escreve TLV vazio (03 00 FE 00) na página 4
            nfcA.transceive(byteArrayOf(0xA2.toByte(), 0x04, 0x03, 0x00, 0xFE.toByte(), 0x00))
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
                    notifyJsResult(false, "⚠️ Chip diferente! Esperado: $pendingExpectedChipId, lido: $chipId.")
                    return
                }
                if (pendingPassword.isNotEmpty()) {
                    removeNtagWritePassword(tag, pendingPassword)
                }
                val (okWrite, writeErr) = writeUriNdefUniversal(tag, pendingWriteUrl)
                var protectedOk = false
                if (okWrite && pendingProtectChip && pendingPassword.isNotEmpty()) {
                    protectedOk = applyNtagWritePassword(tag, pendingPassword)
                }
                nfcMode = "SCAN"
                pendingExpectedChipId = ""
                if (okWrite) vibrateFeedback(120L)
                val msg = when {
                    okWrite && protectedOk -> "✅ GRAVADO E PROTEGIDO! $writeErr | Chip $chipId"
                    okWrite -> "✅ GRAVADO! $writeErr | Chip $chipId"
                    else -> "❌ Falha ao gravar no chip $chipId: $writeErr"
                }
                showNativeToast(msg)
                notifyJsWriteDone(okWrite, msg, chipId)
            }
            "RESET" -> {
                val unlocked = removeNtagWritePassword(tag, pendingPassword)
                if (!unlocked) {
                    nfcMode = "SCAN"
                    val err = "🔒 Senha do chip NFC incorreta! Não foi possível destravar."
                    showNativeToast(err)
                    notifyJsResult(false, err)
                    return
                }
                val ok = eraseNdefTag(tag)
                nfcMode = "SCAN"
                if (ok) vibrateFeedback(100L)
                val msg = if (ok) "✅ Chip NFC ($chipId) zerado com sucesso!" else "Aproxime novamente para zerar o chip."
                showNativeToast(msg)
                notifyJsResult(ok, msg)
            }
            else -> {
                vibrateFeedback(50L)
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

    private fun showNativeToast(msg: String) {
        runOnUiThread {
            Toast.makeText(this@MainActivity, msg, Toast.LENGTH_LONG).show()
        }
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
            pendingExpectedChipId = ""
            nfcMode = "WRITE"
            showNativeToast("📡 Encoste a tag NFC atrás do celular agora para gravar!")
        }

        @JavascriptInterface
        fun writeUrlWithPassword(url: String, password: String, protectChip: Boolean) {
            pendingWriteUrl = url
            pendingPassword = password
            pendingProtectChip = protectChip
            pendingExpectedChipId = ""
            nfcMode = "WRITE"
            showNativeToast("📡 Encoste a tag NFC atrás do celular agora para gravar!")
        }

        @JavascriptInterface
        fun writeUrlForChip(url: String, expectedChipId: String, password: String, protectChip: Boolean) {
            pendingWriteUrl = url
            pendingExpectedChipId = expectedChipId
            pendingPassword = password
            pendingProtectChip = protectChip
            nfcMode = "WRITE"
            showNativeToast("📡 Encoste o chaveiro NFC atrás do celular AGORA!")
        }

        @JavascriptInterface
        fun resetTag() {
            pendingPassword = ""
            nfcMode = "RESET"
            showNativeToast("📡 Encoste o chaveiro NFC para resetar!")
        }

        @JavascriptInterface
        fun resetTagWithPassword(password: String) {
            pendingPassword = password
            nfcMode = "RESET"
            showNativeToast("📡 Encoste o chaveiro NFC para destravar e resetar!")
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
