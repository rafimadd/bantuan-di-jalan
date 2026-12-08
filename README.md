# Bantuan di Jalan (versi Firebase)

Aplikasi saling bantu di perjalanan (mudik, touring, tol): montir, bengkel, bensin, derek, medis, istirahat, pengendara lain.
Teknologi: **Firebase Authentication (email + password)** + **Cloud Firestore** (realtime), tampilan HTML/CSS/JS, cangkang Android (Kotlin, WebView).
Seluruhnya berjalan di paket **Spark (gratis)**: tanpa kartu kredit, tanpa server sendiri.
Cara pasang: `START_HERE.txt`.

## Arsitektur (tanpa server)
```
Android (WebView, web/ di dalam APK)  atau  browser
        |  Firebase JS SDK
        v
Firebase Authentication  +  Cloud Firestore (dijaga firestore.rules)
```
- `web/js/model/api.js` = lapisan data (Firebase). Di sinilah "SI" lokal (pencocokan Someone/Something/Somewhere dan sistem poin) berjalan, **di perangkat**,
  karena paket gratis tidak punya Cloud Functions.
- `firestore.rules` = aturan keamanan: hanya pengguna login; hanya pemilik yang mengubah/menghapus postingannya; chat hanya untuk 2 peserta;
  lokasi langsung hanya terlihat pembuat postingan; ukuran data dibatasi; lonjakan poin dibatasi.

## Koleksi Firestore
| Path | Isi |
|---|---|
| `users/{uid}` | name, points, ratingSum, ratingCount, lastSeen |
| `users/{uid}/events/*` | riwayat poin (+/-) |
| `users/{uid}/notifications/*` | match, chat, poin, terima kasih, dll. |
| `items/{id}` | satu permintaan bantuan (kategori, SSS, kendaraan, warna, darurat, GPS, foto, resolved, partner, rating) |
| `items/{id}/live/{uid}` | lokasi langsung penolong |
| `conversations/{itemId_uid}` + `/messages/*` | chat 2 orang (teks, foto, lokasi, voice note) |

## Pemetaan ke syarat dosen (Session 10)
| No | Syarat | Di aplikasi |
|---|---|---|
| 1 | SI lokal menganalisis permintaan SSS, memberi tahu lewat TTS | Permintaan baru dari orang lain memicu peringatan (dibacakan TTS), pencocokan permintaan serupa (`SI` di api.js), tombol **Bacakan** untuk ringkasan |
| 2 | URP sebagai sistem poin, SI memutuskan + dan - | +10 menolong, +3 respons cepat, +2 menutup postingan, +1..5 postingan lengkap, +2/+3 rating bagus; -3 duplikat, -2 judul asal-asalan, -2 spam |
| 3 | Kamera untuk menyatakan maksud, hasil dibuat SI | Foto -> MobileNet (butuh internet sekali) -> kebutuhan, judul, keterangan |
| 4 | Mikrofon untuk menyatakan maksud -> STT | Tombol **Bicara**: kebutuhan, judul, lokasi, kendaraan, warna, darurat, nomor WA, waktu, GPS terisi otomatis |
| 5 | GPS untuk kolaborasi terdekat | **Lokasiku**, urut terdekat, kolaborasi terdekat (haversine), lokasi langsung penolong |
| 6 | Tanpa koneksi: infrared / bluetooth / wifi | Daftar terakhir tetap terbaca (cache), laporan masuk antrean lalu terkirim otomatis; SOS disebar via **Nearby Connections (Bluetooth/WiFi)**. Infrared tidak dipakai (HP umumnya tanpa IR blaster) |

## Batas paket gratis (Spark), yang perlu diketahui
- Firestore: 1 GiB data, 50 ribu baca/hari, 20 ribu tulis/hari, 20 ribu hapus/hari (per project). Cukup untuk demo/kelas.
  Aplikasi memakai listener realtime (hemat baca) dan menulis seperlunya.
- **Cloud Storage dan Cloud Functions butuh paket berbayar (Blaze), jadi tidak dipakai.** Konsekuensinya:
  - Foto dan voice note disimpan kecil sebagai teks di dokumen (foto dikompres ~250 KB, voice note maks 20 detik).
  - Transkrip voice note (butuh server) ditiadakan. STT untuk form laporan tetap ada (Android SpeechRecognizer).
  - Notifikasi push saat aplikasi benar-benar ditutup (butuh FCM + Functions) tidak ada. Notifikasi sistem Android muncul selama aplikasi masih berjalan / diminimalkan.
  - Anti-curang poin dilakukan di aplikasi + dibatasi rules; tidak sekuat server. Untuk produksi sungguhan, pindahkan logika poin ke Cloud Functions (Blaze).

## Kejujuran soal pengujian
Logika dan tampilan diuji otomatis di Chromium memakai Firebase **tiruan** (daftar email, laporan, realtime antar pengguna, chat, rating, poin, antrean offline, lokasi langsung).
`firestore.rules`, SDK Firebase asli, dan kode Android/Kotlin belum bisa saya jalankan di sini. Jika ada error (terutama "permission-denied"), kirim pesannya.
