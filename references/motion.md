# İnsan, Araç ve Obje Hareketi

Hareketli film yaparken oku. Kod `assets/rig/actors.js` ve `assets/rig/motion.js` içinde. Tam örnek `assets/example-street-film/scene.js`.

## Önce koreografi

Kamera ve kaplamadan önce kim, nerede, ne zaman sorusunu çöz. Çakışmaları ancak o zaman önlersin.

1. **Ana olayı zamana çak:** Filmin kalbi olan anı sabitle (`BRAKE_T`, `STOP_T`). Diğer her şeyi ondan geriye hesapla. Taksinin başlangıç noktası, fren anı ve durduğu yerden çıkıyor; elle tahmin edilmiyor.
2. **Yolları kontrol et:** Yayalar merdivenin, koşucu arabanın, kamera nesnenin içinden geçmesin. `snapshot --angle top` ile tepeden bak.
3. **Her olaya neden ver:** Top düşer, kurye manevra yapar, taksi fren yapar, kuşlar havalanır. Rastgele hareket gürültüdür, nedenli hareket hikâyedir.
4. **Arka plan yaşasın:** Yürüyen insanlar, geçen arabalar, sallanan ağaçlar. Ama geniş planda dikkat dağıtmayacak kadar yavaş ve küçük.

## Değişmez kural

Her şey zamanın saf fonksiyonudur. Bir kare herhangi bir sırada, birkaç kez istenir. Biriktirme gerektiren her şey (faz, yay) kurulumda tabloya çevrilir: `speedProfile`, `springTrack`, `walker` bunu kendisi yapar.

## İnsanlar

```js
const person = createCharacter({
  height: 1.7, build: 0.92, head: 1,
  skinTone: 0xa66b45, hairStyle: "bun", hairColor: 0x15100c,   // short bob long bun curly bald
  top: M.nylon({ tint: 0x128a86 }), bottom: M.denim(), shoes: 0xf04e30,
  sleeves: "short", legs: "long", hat: "cap", backpack: M.leather(),
});
scene.add(person.root);
const w = walker(person, groundPath([[-30, 0, 5], [30, 0, 5]]), [[0, 1.4], [40, 1.4]]);
film.onUpdate((t) => w.update(t));
```

- **Hız her şeyi belirler:** `gaitForSpeed(v)` adım boyunu, kol salınımını, öne eğilmeyi ve zıplamayı hızdan türetir. 1.2–1.6 m/sn yürüyüş, 3.5–5 m/sn koşu. Hız anahtarlarını değiştirmek yürüyüşü koşuya çevirir.
- **Ayak kaymaz:** Faz, kat edilen mesafeden gelir. Elle `phase` verme, kayar.
- **Hikâye pozları:** `person.pose({...})` veya `w.update(t, {...})` ile üstüne yaz: `crouch` (metre), `lean` (radyan), `twist`, `headYaw`, `headPitch`, `footL`, `footR`.
- **Bir şeyi tutmak:** `handR: { pos: [x, y, z], w: 0..1, pitch }`. Konum vücut uzayındadır (kök ayakların arasında, +Z ileri). `w` 0'dan 1'e yumuşak giderse el oraya uzanır. Dünya konumunu `toBody` ile çevir (örnekte var).
- **Nesneyi taşımak:** Nesne kendi hikâyesini `ballPos(t)` gibi tek fonksiyonda anlatır: düşer, yuvarlanır, ele geçer, atılır. El konumu önce hesaplanır.
- **Oturan ve süren kişi:** `hipsOffset`, `footL/R`, `handL/R` hepsini verir. `rider` ve `createCar({ driver })` bunu kullanır. Oturan kişinin kafası tavanı geçmesin: kalça yaklaşık 0.5 m.

### Tuzaklar

Bunların hepsi örnek filmi çekerken gerçekten yaşandı. Görürsen ilk buraya bak.

| Belirti | Neden | Çözüm |
|---|---|---|
| Kişi yanlış yöne bakıyor, ayakkabısı aracın kapısından çıkıyor | `pose()` her çağrıda `yaw` değerini de ayarlar, varsayılanı 0 | `pose({ yaw })` ver. Oturan sürücüde `yaw: Math.PI / 2` |
| Şapka veya kafa tavandan çıkıyor | Kalça yüksek veya koltuk tavanın alçaldığı yerde | Kalça 0.5 m, sürücüyü tavanın en yüksek yerine al |
| Ayak aracın altından çıkıyor | Ayak hedefi araç zemininin altında | `footL/R` en az gövde tabanının üstünde |
| Yaya merdivenden veya nesneden geçiyor | Düz yol, engel hesaba katılmamış | Yola engelin etrafından dolaşan ara nokta ekle |
| Kişi nesneyi tutmuyor, eli havada | El hedefi vücut uzayında değil | Dünya konumunu `toBody` ile çevir, `w` ile yumuşat |
| Bel hizasında tırtıklı kenar | Üst ve alt kıyafet aynı yarıçapta | Etek ucunu dışta tut |
| Saçın içinden kafatası görünüyor | Kapak kafatasından küçük | Yarıçapı büyüt, yukarı al |
| Kadrajda kafa kesiliyor | Lens uzun, özne yakın | Vücut boyu kadrajın %70'i: 35mm lensle yaklaşık 4.5 m |
| Yakın planda önden koyu bir şey geçiyor | Takip kamerasının yolunda park halinde araç var | Kamera yolunu boşalt |
| Aynı adlı değişken ezilmesi | Fonksiyon parametresi dıştaki sabiti gölgeliyor | Sabitlere büyük harf ve ayrı ad ver |
| Sürücü görünmüyor, altyazı anlatıyor | Direksiyon yüzün önünde, telefon kapı hizasının altında | Direksiyonu çenenin altına, tutulan nesneyi cam hizasına al |
| Yeni araç gövdesinde tuhaf delik veya fazla parça | Loft ucu açık, parça gövde yüzeyinin dışında | Burun kapağı ekle, parçayı o yükseklikteki gövde genişliğine göre konumla |

### Kalite sınırı, açıkça

Bu vücutlar stilize animasyon filmi kalitesindedir: oyuncak ve kısa film görünümü, abartısız. Fotoğraf gerçekçiliğinde insan vermez; yüz yakın planında oyunculuk beklenmez. Bunu kullanıcıya baştan söyle.

Gerçekçi karakter veya özel bir kostüm gerekiyorsa rigli model yükle:

```js
const hero = loadRigged("assets/person.glb", { clip: "Walk" });
scene.add(hero.holder);
film.onUpdate((t) => { hero.setTime(t); hero.holder.position.set(...w.at(t).pos); });
```

Model dosyasını kullanıcı sağlar veya lisansını doğrulayarak indirirsin. Dosyayı projeye koy; yayın sırasında uzaktan yükleme. Bu yol küçük bir kemikli test modeliyle sınandı: kemik bükülmesi, klibin zamana bağlı oynaması, gölge ve yansıma çalışıyor. Gerçek bir insan modeliyle ilk kullanımda ölçeğe, yön eksenine ve klip adlarına bak (`state.clips`). Kemer ve saç gibi ince parçalarda gölge gürültüsü olursa `castShadow` kapat.

Kameraya kadraj ver: geniş ve orta planda hareket, yakın planda eller, ayaklar, nesneler. Yüz yakın planı stilize vücutta zayıf halkadır.

## Araçlar

```js
const taxi = createCar({ color: 0xe0a400, taxi: true, driver: person, plate: "TAXI 28" }); // type: sedan | van
const drive = driver(taxi, path, [[13, 12], [18.7, 12], [20.2, 0]], { from: 12, to: 31, lockBelow: { at: 18.8 } });
film.onUpdate((t) => drive.update(t));
```

- **Hız anahtarları fiziktir:** İki anahtar arası ne kadar kısaysa o kadar sert. Burun dalışı, geri oturma ve yalpa bu hızdan bir yayla hesaplanır, elle anime edilmez.
- **Fren lambası** ivmeden otomatik yanar. **Tekerlek** mesafeden döner, `lockBelow` kilitler. **Direksiyon** yolun eğriliğinden gelir.
- **Yol** `groundPath` ile metre cinsindendir. Trafik yönü ve şerit için `z` kullan.
- **Bisiklet:** `rider(createBicycle(), person, path, speedKeys)`. Pedal, ayak, el ve viraj eğimi otomatiktir.
- Motosiklet, otobüs, tekne gibi başka araçlar için `createCar` yapısını örnek al: gövde `bodyPivot` içinde, tekerler dışarıda, hareket bir `driver` fonksiyonunda.

## Objeler

| Araç | İş |
|---|---|
| `bounces([[t, [x,y,z]], ...])` | Sadece temas anlarını yaz, kavisleri yerçekimi doldurur. `.impact(t)` ezilme ve ses için |
| `film.burst({ at, origin, count, speed, up, life, color })` | Su, kıvılcım, toz. Her parça balistik eğridir |
| `film.sparks({ count })` | Hareketli küçük parlak noktalar |
| `springTrack(input, opts)` | Taşma ve salınım: süspansiyon, zıplayan tabela, sallanan lamba |
| `speedProfile(keys)` | Hız, mesafe ve ivme |

Su ve toz parçacıkları sönük olsun (`color` 0.3–0.5). Parlak olurlarsa beyaz nokta gibi görünürler.

## Kamera hareketli konuda

- `track: (t) => ({ pos, look, lens, fstop, focus, roll })` öznenin konumundan hesaplanır, öznenin üstünden kaymaz.
- Hızlı özneyi yan yana izle: arka plan akar, özne net kalır. Hız hissi buradan gelir.
- Aksiyonda kesme kullan. Kesmesiz tek kamera anlatımlı filmlerde iyidir; aksiyonda göz nedeni kesmeden okur. `setShots` her `at` değerinde keser.
- Tele lens (85mm+) ile uzak nesne hızla büyür, tehlike hissi verir.
- Çarpışma öncesi kısa süreli yakın plan, sonra sessizlik. Sesi ve müziği birlikte kes.
