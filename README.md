# 3D Animatör

Claude için bir skill. Blender açmadan, her karesi kodla üretilen sinematik 3D film yapar: Three.js + HyperFrames, çıktı MP4.

Skill, modele bir 3D animatörün kararlarını aldırır: kamera, ışık, kaplama, hareket ve ses. Sonra bunları uygulayan altyapıyı ve hataları yakalayan taramayı verir.

## Neler var

- **Film altyapısı:** Hareket bulanıklığı, lens bulanıklığı, yumuşak gök ışığı, ıslak zemin yansıması, renk düzeltme.
- **Kaplamalar:** Gerçek ölçekte, kodla üretilen asfalt, beton, tuğla, ahşap, boya, krom, kumaş ve daha fazlası. Görsel dosyası gerekmez.
- **Hareket:** Ayağı kaymayan yürüyen ve koşan karakterler; süspansiyonlu araçlar, bisiklet, sekip yuvarlanan objeler, su sıçraması.
- **Ses:** Dış ses, kayıt ve müzik miksi, altyazı zamanlaması.
- **Kalite taraması:** Siyah kare, donma, parlama, ses seviyesi, işitilmeyen kelime kontrolü ve incelemek için kare sayfaları.
- **Örnekler:** Hareketli sokak filmi (`assets/example-street-film`), dış sesli "AI çipinin içi" filmi (`assets/example-chip-film`), kaplama sayfası (`assets/material-swatches`).

## Kurulum

Klasör adı `3d-animator` olmalı.

Windows:

```bash
git clone https://github.com/metehan2236/3d-animator "%USERPROFILE%\.claude\skills\3d-animator"
```

macOS ve Linux:

```bash
git clone https://github.com/metehan2236/3d-animator ~/.claude/skills/3d-animator
```

Sonra Claude Code'u yeniden başlat ve bir film iste: "Yağmurlu bir sokakta geçen 20 saniyelik 3D kısa film yap."

## Gerekenler

- Node.js ve ffmpeg. HyperFrames `npx` ile iner.
- İnternet. Three.js ve GSAP render sırasında CDN'den yüklenir.
- Donanım grafik kartı önerilir. 30 saniyelik sokak filmi RTX 4060'ta yaklaşık 18 dakika sürdü. Grafik kartı olmadan çok daha uzun sürer.
- İsteğe bağlı: Dış ses ve konuşma kontrolü için Python 3.12 (`kokoro-onnx`, `soundfile`, `faster-whisper`). Ses karnesi için [earshot](https://github.com/Leonxlnx/earshot). Kurulum `SKILL.md` içinde.

## Sınırlar

- İnsanlar stilizedir, fotoğraf gerçekçiliği ve yüz oyunculuğu yoktur. Gerçekçi insan için film AI video aracına referans olarak verilir. Bu yol henüz uçtan uca denenmedi.
- Fizik sanat yönetimlidir, gerçek simülasyon değildir. Kumaş, saç ve akışkan simülasyonu yoktur.
- Skill'in dış ses aracı Türkçe bilmez, Türkçe ses dışarıdan gelir.
- Dikey (9:16) film hareketli örnekle denenmedi.
- Skill temiz bir oturumda sıfırdan çalıştırılarak henüz sınanmadı.

## Lisans

Bu depodaki kod ve belgeler [MIT](LICENSE) lisanslıdır. Filmde kullandığın ses, müzik ve modeller kendi lisanslarına tabidir.

## Dosya notları

Depoda ses, müzik veya film dosyası yoktur. Sokak örneğinin ses kaynakları ve lisansları `assets/example-street-film/SOURCES.md` içinde listelidir; her dosyayı kendi sayfasından indirip lisansını tekrar kontrol et. Three.js ve GSAP pakete dahil değildir, kendi lisansları geçerlidir.
