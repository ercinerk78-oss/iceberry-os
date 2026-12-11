# Konsinye Makineler: Ariza ve Bakim

Sonraki fotoğraf/belge ve bildirim geliştirmesi: `docs/consignment-machines-files-alerts.md`. Buradaki kalan işler ilk arıza/bakım tesliminin tarihsel durumudur; güncel test açıkları yeni rapordadır.

## Kapsam
Makine envanteri ve transfer yapisi korunarak ariza/bakim kayitlari eklendi. Gelistirme `codex/consignment-machines` dalindadir. Canli migration, main birlestirme, push veya deployment yapilmadi.

## Dosyalar
- `prisma/schema.prisma`
- `prisma/migrations/20261211120000_machine_faults/migration.sql`
- `src/lib/machines/fault-domain.ts` ve `fault-domain.test.ts`
- `src/lib/machines/fault-service.ts`
- `src/lib/machines/service.ts`
- `src/app/warehouse/machines/actions.ts` ve `page.tsx`
- `src/components/machines/machine-service-forms.tsx`
- `src/components/machines/machine-forms.tsx`
- `scripts/start-machine-sandbox.mjs`
- `scripts/verify-machine-postgres.mjs`
- Bu rapor ve cekirdek teslim raporu.

## Modeller ve Is Kurallari
- `MachineFault`: FAULT / MAINTENANCE turu, kategori/ad snapshoti, onem, aciklama, bildirilen tarihteki konum snapshoti, kullanici, teknik asamalar, onarim sonucu, parcalar, servis, Decimal(14,2) maliyet ve para birimi.
- `MachineFaultCategory`: yedi baslangic kategorisi; yeniden adlandirma ve pasife alma. Eski kayitlarda kategori adi degismez.
- Envanter, stok, sevkiyat, fatura, royalty ve saglik puani kayitlari bu islemlerden etkilenmez. Onarim maliyeti bilgi alanidir; finansal hareket uretilmez.
- Raporlama tarihi icin konum gecmisinde eslesen bir aralik bulunmasi zorunludur. Gelecek tarih ve geriye giden asama tarihleri reddedilir.
- Ariza ve transfer ayni makine satir kilidini ve Serializable transaction kullanir. Kayit surumu eskiyse islem reddedilir; otomatik, kontrolsuz tekrar yapilmaz.
- Birden cok acik ariza tutulabilir. Diger calismayi engelleyen/kritik ariza varken tek onarim makineyi calisir yapmaz.
- Tamir basladiginda teknik durum IN_REPAIR; son engelleyici ariza onarilinca WORKING; onarilamadi sonucu OUT_OF_SERVICE olur. Fiziksel konum degismez.
- Calismayi engellemeyen rutin bakim acilmasi tek basina teknik durumu bozmaz. Kritik onem secimi her zaman calismayi engeller.
- Acik kayit varken manuel WORKING gecisi engellenir. Kapanmamis servis kaydi varken RETIRED gecisi engellenir. Onarilmis kaydin idari kapanisi sonradan verilmis teknik durumu degistirmez.
- Kapali servis kaydi ve bildirim kimligi/konumu veritabaninda degistirilemez; fiziksel silme yoktur. Her asama makine islem gunlugune onceki/yeni degerlerle eklenir. Kategori degisiklikleri AuditLog'a kaydedilir.
- Calisma disi sure yalniz "Makine calisamiyor" kayitlarinin bildirim-onarim araliklarina dayanir; cakisan araliklar birlestirilir. Onarim tarihi olmayan kayitlarda sure bugune kadar devam eder. Kayit disi durus/iyilesme zamanlarini tahmin etmez; tam telemetri veya uretim kaybi olcumu degildir.

## Ekran ve Islemler
Yeni route yerine mevcut `/warehouse/machines?id=...#machine-service` ayrinti bolumu kullanilir. Ariza/bakim ekleme, servis bekliyor, tamir, onarildi, kapatildi asamalari; onarim bilgileri ve maliyet gosterilir. Ana tabloda ariza sayisi ve son ariza tarihi bulunur. Ayrintida toplam/son 12 ay ariza, bakim, acik kayit, cakismasiz kayitli durus suresi, son onarim ve tekrarlayan kategori bilgisi vardir. Bakimlar ariza sayisina eklenmez.

Server Action: `saveMachineServiceRecord` -> yetki denetimli `createMachineFault`, `updateMachineFault`, `saveMachineFaultCategory`. REST mutasyon endpointi eklenmedi. Hatali form gonderiminde girilen degerler korunur.

## Yetkiler
Depo sorumlusu mevcut machines.manage izniyle ariza ve bakim islemlerini yapar. Genel mudur/operasyon muduru varsayilan olarak salt okunurdur; ayrica manage verilirse islem yapabilir. Kategori yonetimi manage izni bulunan bu iki merkez rolune aittir. Atamali merkez kullanicisi yalniz kendi yetkili otellerindeki makine ve o otellerde bildirilen servis kayitlarini gorur. Sube/otel kullanicisi merkez ekranina giremez.

## Dogrulama
- Yerel PGlite: iki migration sirayla uygulandi, yedi kategori olustu. Coklu ariza, Decimal maliyet, negatif tutar, eksik kapatma alanlari, degismez bildirim/kapali gecmis ve tarih sirasi kontrolleri gecti.
- Tarayici, yerel gercek giris formu/depo test hesabi: iki ariza acildi. Ilki 1250,50 TL onarim maliyetiyle kapatildi; digeri acikken makine arizali kaldi. Ikincisi tamire alindi; manuel Calisir istegi reddedildi. Son onarim kapaninca Calisir oldu. Gecmis ve maliyet korundu.
- Calismayi durdurmayan planli bakim olusturuldu; makine Calisir kaldi ve bakim sayisi 1/ariza sayisi 2 oldu. Mobil gorunum ekran goruntusu incelendi; tarayici konsolunda hata/uyari yoktu.
- 336 otomatik test basarili. Prisma validate/generate, TypeScript ve production build basarili. Lint 0 hata; onceki `draft-list-controls.tsx:35` uyarisi devam ediyor. Canli migration adimi yerel build'de atlandi.
- Yerel PGlite socket adaptoru gercek cok baglantili PostgreSQL degildir. Arka plan indirme/prefetch isteklerinde onceki testte gorulen baglanti siniri nedeniyle dosya linkleri normal indirme baglantisi yapildi. Gercek PostgreSQL yuk/eszamanlilik testi yayindan once ayrica gerekir.

## Kalanlar
Fotograf/belge ekleri, bildirim/esik yonetimi ve kapsamli servis CSV/Excel raporlari bu asamada eklenmedi. Yeni kategori yonetimi ve atamali merkez sorumlusu kapsamlarinin gercek PostgreSQL uzerinde entegrasyon testleri, maliyet duzeltme gibi gerekceli yetkili duzeltme akisinin tasarimi ve mevcut tum otel dislama ekranlarinin kontrolu sonraki asamadadir. Production yayini ayrica onay ve migration on kontrolu gerektirir.
