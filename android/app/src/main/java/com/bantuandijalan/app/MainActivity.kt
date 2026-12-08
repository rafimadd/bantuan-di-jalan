package com.bantuandijalan.app

import android.Manifest
import android.annotation.SuppressLint
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Matrix
import android.location.Location
import android.location.LocationListener
import android.location.LocationManager
import android.media.ExifInterface
import android.media.MediaRecorder
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.CancellationSignal
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import android.util.Base64
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat
import androidx.core.content.FileProvider
import org.json.JSONObject
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.io.File
import java.util.concurrent.atomic.AtomicBoolean
import android.content.ActivityNotFoundException
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import android.webkit.JavascriptInterface
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.webkit.WebViewAssetLoader
import android.widget.Toast
import androidx.activity.result.contract.ActivityResultContracts
import androidx.activity.addCallback
import androidx.appcompat.app.AppCompatActivity
import java.util.Locale

/**
 * Cangkang (shell) Android: membuka web app Bantuan di Jalan di WebView.
 * Seluruh UI dan logika ada di web/, data ada di Firebase (Authentication + Firestore).
 * Kotlin hanya menyediakan hal yang tidak bisa dilakukan WebView sendiri:
 *  - pemilih file/foto (<input type=file>)
 *  - text-to-speech (jembatan ke android.speech.tts)
 *  - membuka link eksternal (WhatsApp, explorer)
 *  - tombol Back
 *  - GPS, kamera, mikrofon (voice note + STT)
 *  - jaringan lokal Bluetooth/WiFi tanpa internet (NearbyMesh, syarat no. 6)
 */
class MainActivity : AppCompatActivity(), TextToSpeech.OnInitListener {

    private lateinit var web: WebView
    private var tts: TextToSpeech? = null
    private var ttsReady = false
    private var fileCallback: ValueCallback<Array<Uri>>? = null
    private var recognizer: SpeechRecognizer? = null
    private var voiceRecorder: MediaRecorder? = null   // perekam voice note chat
    private var voiceFile: File? = null
    private var voiceStartMs = 0L
    private var mesh: NearbyMesh? = null

    // Web app ikut dibungkus di dalam APK (folder web/ -> assets) dan disajikan lewat https://appassets.androidplatform.net.
    // Tidak butuh Laragon / server lokal lagi: data ada di Firebase (Authentication + Firestore).
    private val webUrl = "https://appassets.androidplatform.net/assets/index.html"
    private val assetLoader by lazy {
        WebViewAssetLoader.Builder().addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(this)).build()
    }
    private var photoUri: Uri? = null
    private var afterPermission: (() -> Unit)? = null
    private var onPermissionDenied: (() -> Unit)? = null

    private val permissionLauncher = registerForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) { result ->
        val ok = result.values.any { it }
        val action = afterPermission; val denied = onPermissionDenied
        afterPermission = null; onPermissionDenied = null
        if (ok) action?.invoke() else denied?.invoke()
    }

    private val takePicture = registerForActivityResult(ActivityResultContracts.TakePicture()) { ok ->
        val uri = photoUri
        if (ok && uri != null) deliverPhoto(uri) else js("__bdjPhotoError", "cancelled")
    }

    private val fileChooser = registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { result ->
        fileCallback?.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(result.resultCode, result.data))
        fileCallback = null
    }

    @SuppressLint("SetJavaScriptEnabled", "JavascriptInterface")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        tts = TextToSpeech(this, this)

        web = WebView(this)
        setContentView(web)

        WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG)   // chrome://inspect hanya di build debug
        web.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true            // localStorage: dipakai untuk token sesi & preferensi
            allowFileAccess = false
            allowContentAccess = false
            mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
            userAgentString = userAgentString + " BDJApp/1.0"   // web app mendeteksi mode native lewat ini
        }
        web.addJavascriptInterface(Bridge(), "BDJNative")

        web.webViewClient = object : WebViewClient() {
            override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest) = assetLoader.shouldInterceptRequest(request.url)

            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                val host = Uri.parse(webUrl).host
                if (request.url.host == host) return false      // tetap di dalam app
                openExternal(request.url.toString()); return true
            }

            override fun onReceivedError(view: WebView, request: WebResourceRequest, error: WebResourceError) {
                if (request.isForMainFrame) view.loadData(errorPage(), "text/html", "utf-8")
            }
        }

        web.webChromeClient = object : WebChromeClient() {
            override fun onShowFileChooser(
                view: WebView, callback: ValueCallback<Array<Uri>>, params: FileChooserParams
            ): Boolean {
                fileCallback?.onReceiveValue(null)
                fileCallback = callback
                return try {
                    fileChooser.launch(params.createIntent()); true
                } catch (e: ActivityNotFoundException) {
                    fileCallback = null; callback.onReceiveValue(null); false
                }
            }
        }

        // Tombol Back: biarkan web app menutup sheet/detail dulu, baru keluar.
        onBackPressedDispatcher.addCallback(this) {
            web.evaluateJavascript("(function(){return !!(window.BDJBack && window.BDJBack());})()") { handled ->
                if (handled != "true") {
                    if (web.canGoBack()) web.goBack() else { isEnabled = false; onBackPressedDispatcher.onBackPressed() }
                }
            }
        }

        if (savedInstanceState == null) web.loadUrl(webUrl) else web.restoreState(savedInstanceState)
    }

    // ---------- helper: panggil fungsi JavaScript di halaman ----------
    private fun js(fn: String, vararg args: String) {
        val a = args.joinToString(",") { JSONObject.quote(it) }
        runOnUiThread { web.evaluateJavascript("window.$fn && window.$fn($a)", null) }
    }

    private fun hasPermission(p: String) = ContextCompat.checkSelfPermission(this, p) == PackageManager.PERMISSION_GRANTED

    private fun withPermission(perms: Array<String>, denied: () -> Unit, requireAll: Boolean = false, action: () -> Unit) {
        val granted = if (requireAll) perms.all { hasPermission(it) } else perms.any { hasPermission(it) }
        if (granted) { action(); return }
        afterPermission = action; onPermissionDenied = denied
        permissionLauncher.launch(perms)
    }

    // ---------- Suara -> teks (SpeechRecognizer Android) ----------
    private fun startListening(lang: String) {
        if (!SpeechRecognizer.isRecognitionAvailable(this)) {
            js("__bdjSpeechError", "Pengenal suara tidak tersedia di perangkat ini"); return
        }
        withPermission(arrayOf(Manifest.permission.RECORD_AUDIO), { js("__bdjSpeechError", "Izin mikrofon ditolak") }) {
            recognizer?.destroy()
            val r = SpeechRecognizer.createSpeechRecognizer(this)
            recognizer = r
            r.setRecognitionListener(object : RecognitionListener {
                override fun onReadyForSpeech(params: Bundle?) {}
                override fun onBeginningOfSpeech() {}
                override fun onRmsChanged(rmsdB: Float) {}
                override fun onBufferReceived(buffer: ByteArray?) {}
                override fun onEndOfSpeech() {}
                override fun onEvent(eventType: Int, params: Bundle?) {}
                override fun onPartialResults(partialResults: Bundle?) {
                    val t = partialResults?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull() ?: return
                    js("__bdjSpeech", t, "")
                }
                override fun onResults(results: Bundle?) {
                    val t = results?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull() ?: ""
                    if (t.isBlank()) js("__bdjSpeechError", "Tidak ada suara terdengar") else js("__bdjSpeech", t, "1")
                    r.destroy(); if (recognizer === r) recognizer = null
                }
                override fun onError(error: Int) {
                    val msg = when (error) {
                        SpeechRecognizer.ERROR_NO_MATCH, SpeechRecognizer.ERROR_SPEECH_TIMEOUT -> "Tidak ada suara terdengar"
                        SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS -> "Izin mikrofon ditolak"
                        SpeechRecognizer.ERROR_NETWORK, SpeechRecognizer.ERROR_NETWORK_TIMEOUT -> "Pengenal suara butuh internet"
                        else -> "Gagal mengenali suara ($error)"
                    }
                    js("__bdjSpeechError", msg)
                    r.destroy(); if (recognizer === r) recognizer = null
                }
            })
            val i = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
                putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                putExtra(RecognizerIntent.EXTRA_LANGUAGE, if (lang == "id") "id-ID" else "en-US")
                putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
            }
            r.startListening(i)
        }
    }

    // ---------- Voice note chat (MediaRecorder: rekam suara -> file .m4a -> dikirim ke halaman web) ----------
    @Suppress("DEPRECATION")
    private fun newRecorder(): MediaRecorder = if (Build.VERSION.SDK_INT >= 31) MediaRecorder(this) else MediaRecorder()

    private fun releaseRecorder() {
        try { voiceRecorder?.release() } catch (e: Exception) {}
        voiceRecorder = null
        voiceFile?.delete(); voiceFile = null
    }

    private fun startVoiceRecording() {
        withPermission(arrayOf(Manifest.permission.RECORD_AUDIO), { js("__bdjVoiceError", "Izin mikrofon ditolak") }) {
            try {
                releaseRecorder()
                val dir = File(cacheDir, "voice").apply { mkdirs() }
                val file = File(dir, "vn_${System.currentTimeMillis()}.m4a")
                val rec = newRecorder()
                rec.setAudioSource(MediaRecorder.AudioSource.MIC)
                rec.setOutputFormat(MediaRecorder.OutputFormat.MPEG_4)
                rec.setAudioEncoder(MediaRecorder.AudioEncoder.AAC)
                rec.setAudioEncodingBitRate(32000)      // 32 kbps: 20 detik sekitar 80 KB (disimpan kecil di Firestore)
                rec.setAudioSamplingRate(22050)
                rec.setMaxDuration(30000)               // pengaman; batas 20 detik dijaga oleh halaman web
                rec.setOutputFile(file.absolutePath)
                rec.prepare()
                rec.start()
                voiceRecorder = rec; voiceFile = file; voiceStartMs = System.currentTimeMillis()
                js("__bdjRecStarted")
            } catch (e: Exception) {
                releaseRecorder()
                js("__bdjVoiceError", "Tidak bisa mulai merekam")
            }
        }
    }

    /** deliver = true: kirim hasil ke web. deliver = false: batalkan dan hapus file. */
    private fun stopVoiceRecording(deliver: Boolean) {
        val rec = voiceRecorder; val file = voiceFile
        voiceRecorder = null; voiceFile = null
        if (rec == null || file == null) { if (deliver) js("__bdjVoiceError", "Tidak sedang merekam"); return }
        val seconds = ((System.currentTimeMillis() - voiceStartMs) / 1000).toInt().coerceAtLeast(1)
        var ok = true
        try { rec.stop() } catch (e: RuntimeException) { ok = false }   // dihentikan terlalu cepat -> file tidak sah
        try { rec.release() } catch (e: Exception) {}
        if (!deliver) { file.delete(); return }
        if (!ok) { file.delete(); js("__bdjVoiceError", "Rekaman terlalu singkat"); return }
        Thread {
            try {
                val bytes = file.readBytes()
                file.delete()
                js("__bdjVoiceDone", "data:audio/mp4;base64," + Base64.encodeToString(bytes, Base64.NO_WRAP), seconds.toString())
            } catch (e: Exception) {
                js("__bdjVoiceError", "Rekaman tidak bisa dibaca")
            }
        }.start()
    }

    // ---------- GPS (LocationManager; tidak bergantung pada HTTPS seperti navigator.geolocation) ----------
    private fun sendLocation(l: Location) = runOnUiThread {
        web.evaluateJavascript(String.format(Locale.US, "window.__bdjLocation && window.__bdjLocation(%.6f,%.6f,%.0f)", l.latitude, l.longitude, l.accuracy), null)
    }

    @SuppressLint("MissingPermission")
    private fun fetchLocation() {
        withPermission(arrayOf(Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION),
            { js("__bdjLocationError", "Izin lokasi ditolak") }) {
            val lm = getSystemService(LOCATION_SERVICE) as LocationManager
            val providers = listOf(LocationManager.GPS_PROVIDER, LocationManager.NETWORK_PROVIDER).filter {
                try { lm.isProviderEnabled(it) } catch (e: Exception) { false }
            }
            if (providers.isEmpty()) { js("__bdjLocationError", "Lokasi mati. Nyalakan GPS di pengaturan."); return@withPermission }
            val last = providers.mapNotNull { try { lm.getLastKnownLocation(it) } catch (e: SecurityException) { null } }.maxByOrNull { it.time }
            if (last != null && System.currentTimeMillis() - last.time < 2 * 60 * 1000) { sendLocation(last); return@withPermission }

            val answered = AtomicBoolean(false)
            fun finish(l: Location?) {
                if (!answered.compareAndSet(false, true)) return
                val use = l ?: last
                if (use != null) sendLocation(use) else js("__bdjLocationError", "Tidak bisa mendapatkan posisi")
            }
            Handler(Looper.getMainLooper()).postDelayed({ finish(null) }, 15000)
            val provider = providers.first()
            if (Build.VERSION.SDK_INT >= 30) {
                lm.getCurrentLocation(provider, CancellationSignal(), ContextCompat.getMainExecutor(this)) { loc -> finish(loc) }
            } else {
                @Suppress("DEPRECATION")
                lm.requestSingleUpdate(provider, object : LocationListener {
                    override fun onLocationChanged(location: Location) { finish(location) }
                    @Deprecated("Deprecated in Java") override fun onStatusChanged(p: String?, status: Int, extras: Bundle?) {}
                    override fun onProviderEnabled(p: String) {}
                    override fun onProviderDisabled(p: String) {}
                }, Looper.getMainLooper())
            }
        }
    }

    // ---------- Notifikasi sistem (pesan chat / permintaan bantuan baru saat aplikasi di latar belakang) ----------
    private var notifySeq = 2000
    private fun showSystemNotification(title: String, body: String) {
        val post = {
            try {
                val mgr = getSystemService(android.content.Context.NOTIFICATION_SERVICE) as android.app.NotificationManager
                if (Build.VERSION.SDK_INT >= 26) {
                    mgr.createNotificationChannel(android.app.NotificationChannel("bantuan", "Bantuan & chat", android.app.NotificationManager.IMPORTANCE_HIGH))
                }
                val open = Intent(this, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP)
                val pi = android.app.PendingIntent.getActivity(this, 0, open, android.app.PendingIntent.FLAG_IMMUTABLE or android.app.PendingIntent.FLAG_UPDATE_CURRENT)
                val n = androidx.core.app.NotificationCompat.Builder(this, "bantuan")
                    .setSmallIcon(android.R.drawable.stat_notify_chat)
                    .setContentTitle(title)
                    .setContentText(body)
                    .setStyle(androidx.core.app.NotificationCompat.BigTextStyle().bigText(body))
                    .setContentIntent(pi)
                    .setAutoCancel(true)
                    .build()
                mgr.notify(notifySeq++, n)
            } catch (e: Exception) {}
        }
        if (Build.VERSION.SDK_INT >= 33) withPermission(arrayOf(Manifest.permission.POST_NOTIFICATIONS), {}) { post() } else post()
    }

    // ---------- Jaringan lokal Bluetooth/WiFi (Nearby Connections) ----------
    private fun meshPermissions(): Array<String> = when {
        Build.VERSION.SDK_INT >= 33 -> arrayOf(Manifest.permission.BLUETOOTH_ADVERTISE, Manifest.permission.BLUETOOTH_CONNECT,
            Manifest.permission.BLUETOOTH_SCAN, Manifest.permission.NEARBY_WIFI_DEVICES)
        Build.VERSION.SDK_INT >= 31 -> arrayOf(Manifest.permission.BLUETOOTH_ADVERTISE, Manifest.permission.BLUETOOTH_CONNECT,
            Manifest.permission.BLUETOOTH_SCAN, Manifest.permission.ACCESS_FINE_LOCATION)
        else -> arrayOf(Manifest.permission.ACCESS_FINE_LOCATION)
    }

    private fun startMesh(name: String) {
        withPermission(meshPermissions(), { js("__bdjMeshStatus", "Izin Bluetooth/WiFi dekat ditolak") }, true) {
            try {
                mesh?.stop()
                val m = NearbyMesh(this) { type, value ->
                    when (type) {
                        "status" -> js("__bdjMeshStatus", value)
                        "peers" -> js("__bdjMeshPeers", value)
                        "msg" -> js("__bdjMeshMsg", value)
                    }
                }
                mesh = m
                m.start(name)
            } catch (e: Exception) {
                js("__bdjMeshStatus", "Bluetooth/WiFi dekat tidak tersedia di perangkat ini")
            }
        }
    }

    // ---------- Kamera (aplikasi kamera sistem; hasil diperkecil jadi JPEG <= 900 px) ----------
    private fun launchCamera() {
        try {
            val dir = File(cacheDir, "images").apply { mkdirs() }
            val file = File(dir, "cap_${System.currentTimeMillis()}.jpg")
            val uri = FileProvider.getUriForFile(this, "$packageName.fileprovider", file)
            photoUri = uri
            takePicture.launch(uri)
        } catch (e: Exception) { js("__bdjPhotoError", "Kamera tidak tersedia") }
    }

    private fun deliverPhoto(uri: Uri) {
        Thread {
            try {
                val bytes = contentResolver.openInputStream(uri)!!.use { it.readBytes() }
                val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
                BitmapFactory.decodeByteArray(bytes, 0, bytes.size, bounds)
                var sample = 1
                while (maxOf(bounds.outWidth, bounds.outHeight) / sample > 1800) sample *= 2
                var bmp = BitmapFactory.decodeByteArray(bytes, 0, bytes.size, BitmapFactory.Options().apply { inSampleSize = sample })
                val rotate = when (ExifInterface(ByteArrayInputStream(bytes)).getAttributeInt(ExifInterface.TAG_ORIENTATION, 1)) {
                    ExifInterface.ORIENTATION_ROTATE_90 -> 90f
                    ExifInterface.ORIENTATION_ROTATE_180 -> 180f
                    ExifInterface.ORIENTATION_ROTATE_270 -> 270f
                    else -> 0f
                }
                if (rotate != 0f) bmp = Bitmap.createBitmap(bmp, 0, 0, bmp.width, bmp.height, Matrix().apply { postRotate(rotate) }, true)
                val scale = minOf(1f, 900f / maxOf(bmp.width, bmp.height))
                if (scale < 1f) bmp = Bitmap.createScaledBitmap(bmp, (bmp.width * scale).toInt(), (bmp.height * scale).toInt(), true)
                val out = ByteArrayOutputStream()
                bmp.compress(Bitmap.CompressFormat.JPEG, 78, out)
                js("__bdjPhotoTaken", "data:image/jpeg;base64," + Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP))
            } catch (e: Exception) {
                js("__bdjPhotoError", "Foto tidak bisa dibaca")
            }
        }.start()
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState); web.saveState(outState)
    }

    override fun onInit(status: Int) { ttsReady = status == TextToSpeech.SUCCESS
        tts?.setOnUtteranceProgressListener(object : UtteranceProgressListener() {
            override fun onStart(id: String?) {}
            override fun onDone(id: String?) = notifyTtsDone()
            @Deprecated("Deprecated in Java") override fun onError(id: String?) = notifyTtsDone()
        })
    }

    private fun notifyTtsDone() = runOnUiThread {
        web.evaluateJavascript("window.__bdjTtsDone && window.__bdjTtsDone()", null)
    }

    private fun openExternal(url: String) {
        val uri = Uri.parse(url)
        if (uri.scheme == "tel") {                                // kontak darurat: buka aplikasi telepon (belum menelepon)
            try { startActivity(Intent(Intent.ACTION_DIAL, uri)) } catch (e: ActivityNotFoundException) {}
            return
        }
        if (uri.scheme != "https") return                        // selain itu hanya https (wa.me, dll.)
        try { startActivity(Intent(Intent.ACTION_VIEW, uri)) }
        catch (e: ActivityNotFoundException) { Toast.makeText(this, "Tidak ada aplikasi yang bisa membuka link ini", Toast.LENGTH_SHORT).show() }
    }

    private fun errorPage() = """
        <html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head>
        <body style="font-family:sans-serif;text-align:center;padding:48px 24px;background:#EDF7EF;color:#14211A">
        <h2>Aplikasi gagal dimuat</h2>
        <p>Tutup aplikasi lalu buka lagi. Pertama kali dibuka, HP harus online.</p>
        <p><a href="javascript:BDJNative.reload()" style="color:#1E6B43;font-weight:bold">Coba lagi</a></p>
        </body></html>""".trimIndent()

    /** Hanya method ini yang bisa dipanggil dari JavaScript (objek window.BDJNative). */
    inner class Bridge {
        @JavascriptInterface fun speak(text: String, lang: String) = runOnUiThread {
            val engine = tts
            if (engine == null || !ttsReady) { Toast.makeText(this@MainActivity, "Suara (TTS) belum siap", Toast.LENGTH_SHORT).show(); return@runOnUiThread }
            val result = engine.setLanguage(if (lang == "id") Locale("id", "ID") else Locale.US)
            if (result == TextToSpeech.LANG_MISSING_DATA || result == TextToSpeech.LANG_NOT_SUPPORTED) {
                Toast.makeText(this@MainActivity, "Suara untuk bahasa ini belum terpasang", Toast.LENGTH_SHORT).show()
                return@runOnUiThread
            }
            val max = TextToSpeech.getMaxSpeechInputLength() - 1
            engine.speak(text.take(max), TextToSpeech.QUEUE_FLUSH, null, "bdj")
        }
        @JavascriptInterface fun stopSpeak() = runOnUiThread { tts?.stop() }
        @JavascriptInterface fun openExternal(url: String) = runOnUiThread { this@MainActivity.openExternal(url) }
        @JavascriptInterface fun reload() = runOnUiThread { web.loadUrl(webUrl) }
        @JavascriptInterface fun listen(lang: String) = runOnUiThread { startListening(lang) }
        @JavascriptInterface fun stopListen() = runOnUiThread { recognizer?.stopListening() }
        @JavascriptInterface fun getLocation() = runOnUiThread { fetchLocation() }
        @JavascriptInterface fun notify(title: String, body: String) = runOnUiThread { showSystemNotification(title, body) }
        @JavascriptInterface fun meshStart(name: String) = runOnUiThread { startMesh(name) }
        @JavascriptInterface fun meshSend(json: String) { mesh?.send(json) }
        @JavascriptInterface fun meshStop() = runOnUiThread { mesh?.stop(); mesh = null }
        @JavascriptInterface fun takePhoto() = runOnUiThread { launchCamera() }
        @JavascriptInterface fun startRecord() = runOnUiThread { startVoiceRecording() }
        @JavascriptInterface fun stopRecord() = runOnUiThread { stopVoiceRecording(true) }
        @JavascriptInterface fun cancelRecord() = runOnUiThread { stopVoiceRecording(false) }
    }

    override fun onDestroy() {
        tts?.stop(); tts?.shutdown()
        recognizer?.destroy()
        mesh?.stop()
        stopVoiceRecording(false)
        web.destroy()
        super.onDestroy()
    }
}
