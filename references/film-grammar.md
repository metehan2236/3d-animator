# Film Dili

Bu dil, 29 saniyelik "Blender'sız 3D" tarzı bir kısa filmin kare kare ve ses ses ayrıştırılmasından çıkarıldı. Yöntem gözleme dayanır, o filmin nasıl üretildiği bilinmiyor. Yapıyı yeni konulara uyarla, sahneyi ve metni kopyalama.

## Referans video nasıl ayrıştırılır

Bir MP4 sıkıştırılmış piksel ve ses taşır, kod ya da sahne verisi taşımaz. Bu yüzden tersine mühendislik araçlarıyla değil, gözlem ve ölçümle çözülür:

1. **Kare kağıdı:** Yarım saniyede bir kare çıkar, tümüne bak (`fps=2`, `tile`). Tek kareden yola çıkma.
2. **Yakın kareler:** Geniş planları ve yakın planları en yüksek çözünürlükte aç.
3. **Envanter:** Görünen her nesneyi ve parçasını listele. Referansla kendi sahneni iki sütunlu tabloda karşılaştır, eksikleri işaretle.
4. **Ses:** Spektrogram çıkar (`showspectrumpic`), konuşma ve efekt ritmine bak. Transkripti zaman damgasıyla al.
5. **Işığı oku:** Hangi yüzey hangi ışığı alıyor? Tek ışık gibi görünen şey çoğu zaman ayrı işleri olan birkaç ışıktır.
6. **Ölç ve kıyasla:** `look-stats.mjs` ile tonları ölç, aynı anları yan yana koy, en büyük farkı düzelt, tekrar et.

## Örnek sahneyi konuya uyarlama

Yapı ve teknikler taşınır, nesneler taşınmaz. Çip filmi testinde şunlar öne çıktı:

- **Ölçeği konu belirler:** Makro nesne gerçek ölçekte kurulursa odak bulanıklığı kendiliğinden makro görünür. Ama `fstop`, `shake`, nokta boyutu ve balon boyutu da aynı ölçeğe inmelidir. Santimetre ölçeğinde `fstop` 7–16, `shake` 0.0002 başlangıç noktasıdır.
- **Ölçek değişimini flaşla gizle:** Bir dünyadan diğerine (kartın üstü, çipin içi) savruluş ve pozlama patlamasıyla geç. Sonraki karede kamerayı yeni dünyaya taşı.
- **Mekânın kendi mantığını kullan:** "Oda" her konuda oda değildir. Çipin içinde pencere yerine metal katmanlar ve kolonlar derinliği verir, ışığı veri akışı taşır.
- **Düz kutu yasağı burada da geçerli:** Blokların duvarına baskılı devre, yollara ışık akışı. Tekrar eden nesnede ayrıntı dokudan gelir.
- **Hikâye iskeleti aynı kalır:** Kanca, kalabalık, sıradan görünüm, dönüşüm, açıklama, etiketler, tel kafes, rozet. Kelimeler ve nesneler konuya göre değişir.

## Yapı

Tek cümlede: merak uyandır, sıradan sonucu göster, dönüşümü yaşat, nedenini açıkla, kapat.

| Süre | Vuruş | İzleyicinin aklından geçen | Teknik |
|---|---|---|---|
| %0–10 | **Kanca:** Alçak açıdan süzülüş, ışık hüzmesi, mekân belirir | "Bu ne?" | Geniş lens, görünür hüzme |
| %10–20 | **İddia:** Kahramana yaklaşma, ekranda iddia | "Gerçekten mi?" | Silüet flaşı, ekranda yazı ve üstü çizilme |
| %20–25 | **Sosyal kanıt:** Yüzen balonlar, öğeler havada açılıyor | "Herkes soruyor" | 3D düzlemler, pop efekti, alan derinliği |
| %25–32 | **Sıradan girdi:** Ekrana dalış, tembel istem yazılıyor | "Ben de böyle yazıyorum" | Ekran kadrajı doldurur, tuş sesleri |
| %32–40 | **Sıradan sonuç:** Gri, düz sahne | "Evet, bu çıkıyor" | Tüm sinema ayarları kapalı |
| %40–45 | **Espri ve geçiş:** Yakın plan bir ayrıntı | Gülümseme | Savruluş, kameraya yatış |
| %45–55 | **Dönüşüm:** Aynı mekân, tam görüntü | "Vay" | Pozlama patlaması, darbe sesi, en geniş plan |
| %55–63 | **Sebep:** Sırrın nesnesi yakın planda | "Neymiş?" | Alçak geçiş, odak nesnede |
| %63–75 | **Açıklama:** Ekranda ilerleme, seviye atlama | "Anladım" | Çubuk dolar, onay işaretleri, rozet + darbe |
| %75–88 | **Bileşenler:** Kelimeler sahnede belirir | "Bu kadar şey varmış" | REC vizörü, krom etiketler, ses halkaları |
| %88–93 | **Perde arkası:** Tel kafes bandı | "Kod olduğu doğruymuş" | `film.wire` |
| %93–100 | **Kapanış:** Rozet, çağrı | Eylem | Son savruluş, pop + darbe, karartma |

Süre değişirse oranları koru. 15 saniyelik bir filmde sosyal kanıtı ve perde arkasını çıkar.

## Kamera

- **Sert kesme kullanma.** Geçişler savruluş, ekrana dalış veya bir nesnenin yanından geçiştir.
- **Hareket ve duruş dönüşümlü olsun.** Uzun süzülüş (2–3 sn) → 0.4 sn savruluş → neredeyse duran kısa bekleyiş (1–2 sn) → tekrar.
- **Savruluş:** 0.35–0.5 sn, `inOutQuint`. Hareket bulanıklığı kesmenin yerini alır.
- **Her planda biraz yol** al, en sakin anda bile. Yatış (`roll`) yakın planlarda 4–8°, geniş planlarda 1–2°.
- **Ekrana dalış:** Lens değişmez, kamera ekrana doğru gider. Ekran kadrajı tamamen doldurmasın, kenarda çerçeveyi veya üst barı bırak.
- **Lens hesabı:** 16:9'da 40mm lensle görüş genişliği uzaklığın 0.875 katı, yüksekliği 0.49 katıdır. Nesneyi kadraja oturtmak için önce bunu hesapla.

## Mekân

Kahraman gözün döndüğü yerdir, ama kaliteyi çevresi anlatır.

Derinlik katmanlarla gelir, her geniş planda dört katman olmalı:

- **Ön plan:** Kameraya yakın koyu nesneler: kitaplık, perde. Çoğu karanlıkta kalır, kadrajı çerçeveler.
- **Orta plan:** Kahraman ve masa. Masanın altı da görünür: çekmece, çöp kutusu, kablo.
- **Arka plan:** Duvar rafı ve üstündeki eşyalar, klasörler, kalemlik. Gölgeleri duvarda blok oluşturur.
- **Dış mekân:** Pencereden görünen gökyüzü ve bina silüetleri, stor perde, denizlik.
- **Kameranın konumu:** Kahramanı küçük tut, odayı görmek için geri çekil. Kahraman kadrajın yaklaşık %15'i olabilir.
- **Kahramanın parçaları:** Yakın plana girecek nesneyi gerçek parçalarıyla kur: sürücü yuvaları, ayak, havalandırma, ekran çerçevesi, gerçek tuş düzeni, iki renk tuş.
- **Masa üstü:** Kahraman + 6–10 küçük nesne. Her biri bir kez hikâyede kullanılabilir.
- Sonradan yakın plana alınacak nesneleri (telefon, disket) en baştan yerleştir ve ayrıntılandır.
- Ekran her zaman canlı olmalı, hiçbir an boş kalmamalı. Hikâye ekranın içinden de ilerler.

## Görünüm

Değerler `scene.js` içindeki son halinden alındı ve başlangıç noktasıdır:

- **Işık üç iştir, aynı yönden gelir:** kahramana desensiz ana ışık (`heroKey`), duvarlara iri ve yumuşak bloklar (`slats` 7, `soft` 18), ince çizgiler yalnızca masada boyalı gölge olarak. Çizgiler kahramanın üstüne düşerse görüntü parmaklık gibi olur.
- Krem plastikte temas noktalarına koyu, kenarı turuncu yanık gölgeler (`burn`).
- Parlak yüzeyler için `bakeEnvironment`: masa cilası kendi odasını yansıtır.
- Duvar nötr bej, sıcaklığı ışık verir. Masa doygun koyu kırmızı.
- `blackPoint` 0.012, `contrast` 1.2: Gölgeler gerçekten siyaha gider.
- `midTint` sıcak, `highlightTint` soğuk: Krem yüzey turuncu, en parlak yerler mavimsi beyaz.
- Bloom eşiği 0.95, halo rengi turuncu: Parlak kenarlar yanar gibi görünür.
- `vignette` 0.6, `grain` 0.03, `aberration` 0.0024.

- **Puslu açılış, sert dönüşüm:** Dönüşümden önce siyahlar hafif açık, bloom yüksek (`look.lift`, düşük `contrast`). Dönüşümde siyahlar ezilir, kontrast yükselir.

## Karşılaştırmada gözden kaçan ayrıntılar

Bunlar kare kağıdında fark edilmez, sıkı aralıklı karelerde çıkar. Hızlı anları 0.1 saniyede bir incele.

- **Stil takılması:** İddia anında 0.1'er saniyelik art arda stiller: mavi negatif, siyah üstüne kenar çizgileri, soluk yıkama, gradyan üstüne silüet, kırmızı ton (`look.stylize` 1–4, silüet için `camera.layers`). Ekrandaki yazı bu sırada bozuk harflerle akar, sonra netleşir, sonra üstü çizilir.
- **Kötü render kil değildir:** Renkler solgun durur (`saturation` 0.42), ışık yönsüzdür, duvar düz çizgilidir, ekran yırtık siyah bir şekildir. İzleyici bunu "bozuk varsayılan sonuç" diye okur, kil modeli "henüz bitmemiş iş" diye okur.
- **Nesne hikâyeye katılır:** Disket masada durmaz, havalanır, etiketini kameraya çevirir ve sürücüye girer. Yakın plana alınan her nesneye bir olay ver.
- **Ekranlar küçük olsa da gerçek arayüzdür:** Telefon ekranında durum çubuğu, başlık, gönderen, konuşma balonu, saat ve yazılım tuşları vardır. Gövde masadan açık renkli olmalı ve ekran belirgin bir siyah çerçevenin içinde durmalı, yoksa kenarı kaybolur ve ekran taşmış gibi görünür.
- **Lamba başlığı içi açıktır:** Aşağıdan bakan kamerada parlak bir top gibi görünür, üstten bakan kamerada koyu yeşil. Aynı nesne iki farklı silüet verir.
- **Tel kafes bandı dolu renklidir:** Yalnızca çizgi değil, parlak yeşil dolgu üstüne koyu çizgi.
- **Duvar gölgesi boyanabilir:** İstenen çapraz gölge çubuklarını ışıkla kovalamak yerine duvara yumuşak saydam katman koy.

## Ses

Ölçülen referans (`earshot`): baştan sona tech house müzik, yaklaşık 115 BPM, −14.1 LUFS, yüksek ses aralığı dar (3.5 LU), her 5 saniyelik pencerede müzik ve konuşma var. Filmi taşıyan, kesintisiz müzik üstünde kesintisiz dış sestir. Efektler bunun üstüne eklenir.

- Müzik filmin başından sonuna kadar çalar, dönüşüm anına bir ölçü başı denk getirilir.
- Dış ses baştan sona, kısa cümlelerle, aralar en çok 1 sn. Müzikten en az 9 dB yukarıda.
- Kapanış cümlesinde müziği incelt: son kelime en kolay bastırılan kelimedir.
- Her altyazı kelimesinde çok kısa `tick`, kısık.
- Her savruluşta `whoosh`. Tepesi geçişe denk gelsin, yaklaşık 0.4 sn önce başlasın.
- Dönüşüm öncesi `riser`, tam dönüşümde `thud`.
- Yeni belirenlere `pop`, ekran olaylarına `blip`, yazı yazmaya `click`.

## Altyazı

- Üst orta, iki satırdan fazla değil. Açıklama vuruşunda alta inebilir.
- Kelime kelime bulanıktan nete, sesle aynı anda.
- Anahtar kelime altın rengi, gövde mavi halolu beyaz.
- Satır, dış ses bitene kadar ve biraz sonrasına kadar kalır, sonra hızla söner.
