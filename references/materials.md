# Kaplamalar

Kod `assets/rig/materials.js`. Görsel dosya ve lisans gerektirmez, hepsi kodla üretilir. Hepsini görmek için `assets/material-swatches/` projesini render et.

## Üç kural

1. **Gerçek ölçek:** Doku yoğunluğu metre ile verilir (`tile`), nesne başına değil. Tuğla her duvarda aynı boyda olur. `skinned(geometry, material)` veya `boxUV(geometry, tile)` kullan; ham `BoxGeometry` UV'si dokuyu sündürür.
2. **Haritalar uyuşmalı:** Renk, pürüzlülük ve kabartma aynı şeyi anlatır. Harç hem koyu, hem pürüzlü, hem de çukurdur. Tek renk ve tek pürüzlülük plastik görünür.
3. **Kabartma az olsun:** `normalScale` genelde 0.3–1. Yüksek değer kabartma tablo gibi görünür. İlk testte en sık görülen hata budur.

## Kütüphane

| Yüzey | Fonksiyon | Önemli ayarlar |
|---|---|---|
| Asfalt | `M.asphalt` | `wet` 0–1 ıslaklık, `puddles` 0–1 su birikintisi |
| Beton | `M.concrete` | `tint`, `wet` |
| Kaldırım | `M.pavers` | `slabs`, `tile`, `wet` |
| Tuğla | `M.brick` | `palette`, `mortar`, `soot` |
| Sıva | `M.plaster` | `tint`, `grime` |
| Ahşap | `M.wood` | `planks`, `gloss` |
| Boyalı metal | `M.paintedMetal` | `wear` çizik ve soyulma |
| Fırçalı metal | `M.brushedMetal` | |
| Krom | `M.chrome` | `roughness` |
| Araba boyası | `M.carPaint` | `color`, `flake` |
| Cam | `M.glass` | `tint`, `opacity` |
| Plastik | `M.plastic` | `roughness` |
| Lastik | `M.tyre` | |
| Kot | `M.denim` | `tint` |
| Örgü | `M.knit` | `tint` |
| Pamuk | `M.cotton` | `tint` |
| Naylon | `M.nylon` | `tint` |
| Deri | `M.leather` | `tint` |
| Cilt | `M.skin` | `tint` |
| Saç | `M.hair` | `tint` |
| Lastik top | `M.rubberBall` | `tint` |
| Yaprak | `M.leafy`, geometri `leafGeometry()` | `tint` |

Aynı parametrelerle tekrar çağırmak aynı materyali verir, ayrıca maliyet yoktur. Farklı `seed` farklı desen verir: yan yana iki binada tuğla `seed` değerini değiştir. Yeni bir yüzey gerekiyorsa `materials.js` içindeki `bake` ile aynı şekilde yaz: renk, kabartma ve pürüzlülük tek fonksiyonda.

## Işık kaplamayı gösterir

- **Sahneye önce ışık:** `skyDome` temas gölgeleri ve yumuşaklık verir, `softLight` gerçek güneş kenarı. İkisi olmadan en iyi doku bile düz görünür. 16 alt kareden az olursa sonuç sert kalır.
- **Yansıma gerçek olsun:** Sahne kurulunca `film.bakeEnvironment(konum, güç)` çağır. Boya, cam ve krom o sahneyi yansıtır. Stüdyo ortamı dış çekimde hemen fark edilir.
- **Islak zemin:** `film.mirrorFloor(mesh)` gerçek yansıma ekler. Pürüzsüz alanlar net, pürüzlüler bulanık yansıtır. Kahraman su birikintisini şansa bırakma, ayrı bir şekil olarak koy.
- **Cam:** Araba camı önce yansımadır, sonra içeriyi gösterir. Çok şeffaf cam yok gibi durur.
- **Vitrin:** Düz renk duvar gibi görünür. İçeriyi çiz ve içeriden aydınlat: raf, lamba, derinlik. Örnekte `shopInterior`.

## Sık görülen kaplama hataları

| Belirti | Neden | Çözüm |
|---|---|---|
| Yüzey kabartma gibi | `normalScale` veya `normalStrength` yüksek | Düşür |
| Doku sünmüş | Ham UV | `skinned` veya `boxUV` |
| Kamuflaj deseni | Geniş leke, küçük `tile` ile tekrarlıyor | Lekeyi azalt veya `tile` büyüt |
| Her yer aynı | Tek `seed`, tek renk | `seed`, `tint` ve kirlilik değiştir |
| Parlak yüzeyde nokta nokta yansıma | Işık örnekleri parlama yapıyor | `skyDome` ve `softLight` bunu önler; kendi ışığını `DIFFUSE_ONLY` ile işaretle |
| Su birikintisi keskin kıyılı | Geçiş çok dar | `puddles` düşür |
| Kafa saçın içinden çıkıyor | Saç kapağı kafatasından küçük | Yarıçapı büyüt |
| Araba cam yok gibi | Cam çok şeffaf | Opaklığı artır |
| Tekerlek çevresinde şişlik | Şekil bozulduktan sonra normal hesaplanmış | Normali bozulmadan önce hesapla |
| Damar veya doku bloklu, pikselli | Gürültü basamaklı örneklenmiş | Yönlü doku için `field(size, periodX, oct, seed, pers, periodY)` |
| Beton gözenekleri solucan gibi | Gürültü eşiklenmiş | Yuvarlak delik için `speckle` |
| Koltukta dev doku | Ham kutu UV'si | Doku yoğunluğunu metreye bağla (`createCar` içindeki `part` örnek) |
| Ağaç konfeti gibi | Kare yaprak kartları | `leafGeometry()`, daha çok ve küçük yaprak, tepe içindekileri koyulaştır |
| Lastik düz siyah kütle | Ton çok koyu, sRGB'de 0.1 altı siyah görünür | Kauçuk 0.15–0.2, yan yüzde halkalar |
| Siyah blok delik gibi duruyor | Parçanın kendi ışığı veya yansıması yok | Krom, orta ton malzeme, gerekirse küçük dolgu ışığı |
| Sıçrama asfaltta çizik gibi | Parlak damla hareket bulanıklığıyla çizgi oluyor | `color` 0.2 altına çek, sayıyı azalt |

## Kare kare yakın plan kontrolü

Makine taraması ve küçük sayfalar bunları göstermez. Sokak filminde asılı aynalar, tekerleğe sarkan boya, tekerlek boşluğunun üstünden geçen şerit ve havada duran kapı kolları ancak tam çözünürlükte görüldü. Yakın plan içeren her anı tam boy aç:

```bash
ffmpeg -ss <saniye> -i final.mp4 -frames:v 1 kare.jpg
```

Bir nesne filmde yakın plana girecekse önce o nesneye yakın kamerayla bak: alt, arka, köşeler, başka parçayla birleştiği yerler.
