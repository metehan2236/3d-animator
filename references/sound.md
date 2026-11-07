# Ses

Gerçek kayıt en büyük farkı yaratır. Ölçümde kodla üretilen seslerin `p_real` değeri 0.5–0.6 kalırken gerçek kayıtlar 0.87–0.99 çıktı.

## Kaynak bulma

Kullanıcıdan indirme izni al. Dosya adı, kaynak ve yaklaşık boyutu söyle.

1. **Kod yedek:** `make-sfx.mjs` ve `make-music.mjs` hiçbir şey indirmeden çalışır. İzin yoksa veya internet yoksa onları kullan ve sınırını söyle.
2. **Efekt ve ambiyans:** Freesound, yalnızca CC0 filtresiyle:
   `https://freesound.org/search/?q=<arama>&f=license%3A%22Creative+Commons+0%22&s=Rating+%28highest+first%29`
   Sonuçlar arasında birkaç saniye bekle, site hızlı istekleri reddeder.
3. **Lisansı dosyanın kendi sayfasından doğrula:** `https://freesound.org/s/<id>/` içinde `creativecommons.org/publicdomain/zero` olmalı. Sayfadaki `-hq.ogg` veya `-hq.mp3` önizlemesini indir. Filtreye güvenip geçme.
4. **Müzik:** Mixkit (`https://assets.mixkit.co/music/<id>/<id>.mp3`). Stock Music Free License sosyal medya, reklam ve YouTube için serbest, atıf istemez. TV, radyo, video oyunu, CD/DVD, müzik olarak yeniden yayın ve hak yönetimi sistemine kayıt yasak. Lisans değişebilir, her projede `https://mixkit.co/license/` üstünden oku ve kullanıcıya söyle.
5. **Kayıt defteri:** Her dosya için kaynak, sahip, lisans ve sayfa adresini `assets/raw/sources.json` içine yaz, teslimde listeyi ver.

## Doğru anı bulmak

Kayıtların çoğu uzun ve başında boşluk vardır. `earshot` kuruluysa:

```python
from earshot import api
api.find("run.mp3", "fast footsteps running", top=3)      # start, end ve kalite
api.realness("run.mp3")
```

`z` 3'ün üstü güçlü eşleşmedir. "no match" çıkan parçayı kullanma. Kullanılan ana göre `trim` ver.

## `script.json`

```json
{
  "music": { "file": "assets/raw/track.mp3", "offset": 4, "gain": 0.24, "duck": 0.55, "stops": [18.72], "silence": [[18.72, 25.38]] },
  "beds": [{ "file": "raw/city.mp3", "trim": [2, 58], "gain": 0.36, "from": 0, "to": 30 }],
  "sfx": [{ "file": "raw/skid.mp3", "trim": [6.2, 7.8], "at": 18.72, "gain": 1, "pan": 0, "rate": 1, "fade": [0.01, 0.25] }]
}
```

- `beds`: Sürekli zemin. Sessizlik kesintisi yerine gerçek ortam sesi.
- `silence`: Müziği tamamen keser. Filmin en sessiz anı en büyük etkiyi yapar.
- `rate`: Sesi tizleştirir veya kalınlaştırır. Küçük top için büyük top kaydını 1.1–1.2 ile hızlandır.
- `pan`: −1 sol, 1 sağ. Görüntüdeki konuma uysun.

## Yerleştirme

- Her ses görüntüdeki bir nedenden gelsin ve aynı kareye otursun. Top temas zamanlarını koddan al.
- Vuruş sonrası sessizlik bırak. Fren anında müziği kes, ortam sesi kalsın.
- Her efekt her kesmeye gerekmez. Fazla vuruş ucuz duyulur.
- Dış ses müzikten en az 9 dB yukarıda olsun (`voiceToMusicDb`).
- Tüm miks −14 LUFS, true peak −1 dBTP altına otomatik çekilir.

## Revizede sadece ses değiştiyse

Görüntüyü yeniden render etme:

```bash
ffmpeg -y -i final.mp4 -i assets/soundtrack.wav -map 0:v:0 -map 1:a:0 -c:v copy -c:a aac -b:a 256k -shortest final-mix.mp4
```
