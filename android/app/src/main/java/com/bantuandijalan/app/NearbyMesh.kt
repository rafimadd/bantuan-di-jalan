package com.bantuandijalan.app

import android.content.Context
import com.google.android.gms.nearby.Nearby
import com.google.android.gms.nearby.connection.AdvertisingOptions
import com.google.android.gms.nearby.connection.ConnectionInfo
import com.google.android.gms.nearby.connection.ConnectionLifecycleCallback
import com.google.android.gms.nearby.connection.ConnectionResolution
import com.google.android.gms.nearby.connection.ConnectionsClient
import com.google.android.gms.nearby.connection.DiscoveredEndpointInfo
import com.google.android.gms.nearby.connection.DiscoveryOptions
import com.google.android.gms.nearby.connection.EndpointDiscoveryCallback
import com.google.android.gms.nearby.connection.Payload
import com.google.android.gms.nearby.connection.PayloadCallback
import com.google.android.gms.nearby.connection.PayloadTransferUpdate
import com.google.android.gms.nearby.connection.Strategy

/**
 * Jaringan lokal tanpa internet (syarat no. 6): memakai Google Nearby Connections,
 * yang otomatis memilih Bluetooth / BLE / WiFi antar HP berdekatan.
 * Semua HP mengiklankan diri DAN mencari, lalu saling terhubung (P2P_CLUSTER).
 * Hanya pesan teks kecil (JSON SOS / ack) yang dikirim. Hasilnya dilaporkan ke halaman web lewat [onEvent]:
 *   "status" -> teks status, "peers" -> jumlah perangkat terhubung, "msg" -> JSON yang diterima.
 * Catatan: butuh Google Play Services dan perangkat nyata (emulator tidak punya Bluetooth).
 */
class NearbyMesh(context: Context, private val onEvent: (String, String) -> Unit) {

    private val client: ConnectionsClient = Nearby.getConnectionsClient(context.applicationContext)
    private val serviceId = "com.bantuandijalan.app.mesh"
    private val strategy = Strategy.P2P_CLUSTER
    private val connected = HashSet<String>()
    private val requested = HashSet<String>()
    private var myName = ""
    private var running = false

    private val payloadCallback = object : PayloadCallback() {
        override fun onPayloadReceived(endpointId: String, payload: Payload) {
            if (payload.type != Payload.Type.BYTES) return
            val bytes = payload.asBytes() ?: return
            if (bytes.size > 40000) return
            onEvent("msg", String(bytes, Charsets.UTF_8))
        }
        override fun onPayloadTransferUpdate(endpointId: String, update: PayloadTransferUpdate) {}
    }

    private val lifecycle = object : ConnectionLifecycleCallback() {
        override fun onConnectionInitiated(endpointId: String, info: ConnectionInfo) {
            client.acceptConnection(endpointId, payloadCallback)
        }
        override fun onConnectionResult(endpointId: String, result: ConnectionResolution) {
            requested.remove(endpointId)
            if (result.status.isSuccess) {
                connected.add(endpointId)
                onEvent("status", "Terhubung ke ${connected.size} perangkat terdekat")
                onEvent("peers", connected.size.toString())
            }
        }
        override fun onDisconnected(endpointId: String) {
            connected.remove(endpointId)
            onEvent("peers", connected.size.toString())
        }
    }

    private val discovery = object : EndpointDiscoveryCallback() {
        override fun onEndpointFound(endpointId: String, info: DiscoveredEndpointInfo) {
            // Hanya satu sisi yang memulai koneksi (nama lebih kecil), supaya tidak saling tabrakan.
            if (connected.contains(endpointId) || requested.contains(endpointId)) return
            if (myName >= info.endpointName) return
            requested.add(endpointId)
            client.requestConnection(myName, endpointId, lifecycle)
                .addOnFailureListener { requested.remove(endpointId) }
        }
        override fun onEndpointLost(endpointId: String) { requested.remove(endpointId) }
    }

    fun start(displayName: String) {
        if (running) return
        running = true
        // Akhiran acak membuat nama unik dan urutannya konsisten selama sesi.
        myName = displayName.take(20) + "#" + (1000..9999).random()
        client.startAdvertising(myName, serviceId, lifecycle, AdvertisingOptions.Builder().setStrategy(strategy).build())
            .addOnSuccessListener { onEvent("status", "Siaran aktif, mencari perangkat terdekat\u2026") }
            .addOnFailureListener { e -> onEvent("status", "Gagal menyiarkan: ${e.message}") }
        client.startDiscovery(serviceId, discovery, DiscoveryOptions.Builder().setStrategy(strategy).build())
            .addOnFailureListener { e -> onEvent("status", "Gagal mencari: ${e.message}") }
    }

    fun send(json: String) {
        if (!running || connected.isEmpty()) return
        client.sendPayload(connected.toList(), Payload.fromBytes(json.toByteArray(Charsets.UTF_8)))
    }

    fun stop() {
        running = false
        try { client.stopAdvertising() } catch (e: Exception) {}
        try { client.stopDiscovery() } catch (e: Exception) {}
        try { client.stopAllEndpoints() } catch (e: Exception) {}
        connected.clear(); requested.clear()
    }
}
