# Sinema Kararları

Plan yazarken ve görüntüyü düzeltirken bu dosyaya bak. Değerler başlangıç noktasıdır. Kararı kareye bakarak ver.

## Kamera

Lens, izleyiciyle nesne arasındaki ilişkiyi belirler.

| Lens | His | Kullanım |
|---|---|---|
| 24–32mm | Mekân, yakınlık, hafif abartı | Açılış geniş planı, final, oda tanıtımı |
| 35–40mm | Doğal bakış | Anlatı planları, kaydırmalar |
| 50–65mm | Odaklanmış, sakin | Nesne tanıtımı, ürün |
| 70–100mm | Sıkışmış, mahrem, ayrıntılı | Makro his, ekran ve tuş yakın planları |

Kamera hareketini amacına göre seç:

- **İtiş (push-in):** Önem kazandırır. Duyguyu veya dikkati yükseltir.
- **Çekiliş (pull-out):** Bağlamı gösterir. Finale ve "büyük resim" anına uygundur.
- **Yana kaydırma (slider):** Ön plandaki nesne geçerken derinliği kanıtlar. Önüne her zaman bir şey koy.
- **Vinç yayı (crane arc):** Kahramanca açılış. 3 nokta ver, bakış noktası nesnede kalsın.
- **Hızlı savruluş (whip):** Geçiş. Hareket bulanıklığı kesmeyi gizler, `ease: "inOutQuint"` kullan.

Kurallar:

- Tam durmuş kamera ölü görünür. En sakin planda bile 1–2 cm yol ve `shake: 0.001` kullan.
- `shake` metre cinsindendir. 0.0005–0.002 arası omuz kamerası hissi verir, üstü sarhoş görünür.
- Küçük bir `roll` (±1–3°) yakın planlara enerji katar.
- Kamerayı kahramanın yüksekliğine indir. Tepeden bakış CAD ekranı gibi görünür.

## Odak ve diyafram

Alan derinliği göze nereye bakacağını söyler.

- Yakın plan (20–40 cm): f/5.6–f/11. Bu mesafede küçük diyafram bile çok bulanıklaştırır.
- Orta plan (50–100 cm): f/2.8–f/4.
- Geniş plan (1 m+): f/2–f/4.
- **Odak kaydırma:** `focus: [yakın, uzak]` ile ön plandan kahramana geç. Mesafeyi kameradan nesneye metre olarak ölç.

## Işık

Işık önce hikâyedir, sonra aydınlatmadır. Sahnede ana ışık tektir ve bir kaynağı vardır.

Oran: ana ışık baskın olur, dolgu onun kabaca 1/8–1/4'ü, çevre ışığı (`environment`) 0.1–0.2.

Tarifler:

| Ad | Ana ışık | Dolgu | Ne zaman |
|---|---|---|---|
| Gün batımı panjuru | Turuncu `sunThroughBlinds`, yandan ve alçaktan | Soğuk mavi, zıt taraftan | Sıcak, nostaljik, teknoloji + insan |
| Monitör ışığı | Ekranın kendisi (`film.screen`, yüksek `glow`) ve yakında zayıf `PointLight` | Çok zayıf mor/mavi | Gece, odaklanma, kod |
| Stüdyo ürün | Tepeden yumuşak beyaz, geniş penumbra | Arkadan ince kenar ışığı | Temiz ürün tanıtımı |
| Tek spot | Dar açı, tepeden, koyu arka plan | Yok veya çok az | Dramatik, tek mesajlı |

Işık zamanla değişirse sahne canlanır. Pozlamayı bir vuruşta yükselt, panjuru kaydır veya ekran açılınca odayı aydınlat. Her ışık değişimi bir olaya bağlı olmalı.

Sıcak ana ışık soğuk gölgelerle gerçek görünür. `shadowTint: [0.86, 0.94, 1.12]`, `highlightTint: [1.05, 1.0, 0.94]` iyi bir başlangıçtır.

## Malzeme ve set

CG hissini en çok kusursuzluk verir.

- **Pah:** `rbox` kullan. Keskin köşe ışık yakalamaz.
- **Pürüzlülük:** Sabit değer yerine `speckleMap` kullan. Yansımalar kırılır ve yüzey gerçekleşir.
- **Renk:** Saf gri, saf beyaz, saf siyah kullanma. Krem, kömür, mürdüm ve toprak tonları ışığı daha iyi taşır.
- **Dağınıklık:** Ölçek veren küçük nesneler koy: kupa, kablo, not, kaset. Üç tanesi yeter. Kompozisyonu dengeleyecek şekilde yerleştir, her şeyi hizalama.
- **Kurgu sınırı:** Sadece kameranın gördüğünü modelle. Duvarın arkası, görünmeyen yüzey ve ayrıntı boşa harcanmış vakittir.

## Hareket

Nesne, ağırlığı olduğu için hareket eder. Hiçbir şey anında başlamaz veya anında durmaz.

- **Hazırlık:** Büyük hareketten önce ters yönde küçük bir hareket (2–4 kare).
- **Yerleşme:** Duruştan sonra küçük bir taşma (`outBack`) veya sekme.
- **Gecikme:** Parçalar birlikte hareket etmesin. Ağır olan önce başlar, hafif olan geç yerleşir.
- **Vuruş:** Önemli olay kesme ve sesle aynı karede olsun. Kullanıcı olayı önce görmeli, sonra duymamalı.

Zamanlama (30 fps):

| Olay | Süre |
|---|---|
| Tuş, klik | 2–4 kare |
| Küçük nesne yerleşmesi | 8–15 kare |
| Metin girişi | 8–12 kare |
| Hızlı kamera geçişi | 8–14 kare |
| Sakin kamera hareketi | Çekimin tamamı |

Dönen parçalarda hız değişiyorsa açıyı kapalı biçimde hesapla. Örnek: `r < RAMP ? r*r/(2*RAMP) : r - RAMP/2`. Hızı toplayarak hesaplamak değişmez kuralı bozar.

## Ritim

- Kısa film (15–30 sn): vuruş başına 2–4 sn. İlk 1 sn'de hareket ve soru olsun. Tam yapı için `film-grammar.md`.
- Her 3 sn'de izleyici yeni bir şey görsün: yeni açı, yeni ışık veya yeni bilgi.
- Geri çekilen geniş planı finale sakla. Başta harcarsan final zayıf kalır.

## Ses

İzleyici görüntü kalitesini sesle de ölçer. Sessiz bir 3D sahne ucuz görünür.

Katmanlar, alttan üste:

1. **Oda sesi (`room`):** Baştan sona, %15–20 seviye. Duyulmaz ama yokluğu hissedilir.
2. **Hareket sesi (`whoosh`):** Kamera savruluşunda. Tepe noktası kesmeye denk gelsin, yani kesmeden yaklaşık 0.4 sn önce başlasın.
3. **Temas sesi (`click`, `thud`):** Görüntüdeki olayla aynı karede.
4. **Yükselen gerilim (`riser`):** Açılımdan önce. Tam açılım anında biter, hemen ardından `thud` gelir.
5. **Müzik ve dış ses:** Varsa efektlerin altında kalacak şekilde kıs. Miks için `hyperframes-audio` skill'ine bak.

Görüntüde sebebi olmayan ses koyma. Bir çekimde en fazla bir baskın ses olsun.

## Metin

Metin de sahnenin içinde bir unsurdur.

- **Kısa ve ritmik:** Satır başına 2–5 kelime, sesle eş zamanlı.
- **Yerleşim:** 9:16'da üst %15 ve alt %20 uygulama arayüzüne aittir, buraya önemli metin koyma.
- **Kontrast:** Yazıyı kutuya alma, arkasındaki planı karart veya yumuşak gölge ver.
- **Giriş:** 8–12 kare `blur → net`, küçük `y` kayması.
- **Sahnede metin:** Ekranlar ve etiketler için `film.screen` veya `canvasTexture`. Yazı ışıktan etkilenir ve sahnenin parçası olur.

## Renk ve son dokunuş

Tümü `film.look` üzerinden, abartmadan:

- `contrast` 1.1–1.25, `saturation` 1.0–1.15, `blackPoint` 0.01–0.02
- `vignette` 0.4–0.6
- `grain` 0.02–0.05. Çok yüksek olursa kodek bozulur.
- `aberration` 0.001–0.0025. Sadece köşelerde hissedilmeli.
- `bloom` 0.2–0.35, eşik 0.95+ olsun, sadece gerçekten parlak olan parlasın. Daha yükseği ekranları okunmaz yapar.
- `flash` ve `invert` yalnızca vuruş anlarında, 2–4 kare.
