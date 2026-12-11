# Konsinye Makineler: Yayin Kabul Kontrolu

Tarih: 11 Aralik 2026. Kullanici dosya yukleme, canli ozel depo/bildirim ayarlarinin tamamlanmasini ve sorun yoksa yayinlanmasini onayladi.

## Yayindan Once Dogrulananlar
- `scripts/verify-machine-http.mjs`: yalniz 127.0.0.1:3002 hedefi; sifre sandbox'in o calismaya ozel test parolasidir. Gercek login Server Action cagrisi ile oturum acilir; oturum atlanmaz veya imzali cookie uretilmez.
- Gercek multipart yukleme Server Action'i ile bir PDF ve bir PNG kaydedildi. Iki metadata kaydi olustu. Yetkili indirmede dosya baytlari ve SHA-256 birebir dogrulandi; Content-Disposition attachment ve private/no-store dogrulandi.
- Oturumsuz indirme login'e yonlendirildi. HTML icerikli sahte PNG, baska makinenin arizasina baglama ve atamali salt okunur sorumlunun dosya yazmasi reddedildi. Hata senaryolari yeni kayit olusturmadi.
- Tarayici dosya secici araci onceki turda dosyayi input'a aktaramamisti. Bu arac siniri gercek HTTP/Server Action kabul testiyle ayrildi; tarayici secicisinin otomasyonu basariliymis gibi raporlanmiyor. Yerelde uygulamanin gercek yukleme/depolama/indirme akisi tamamlandi.
- Canli `/settings/storage` -> Ozel Depolamayi Test Et: ozel yukleme, yetkili indirme, icerik dogrulama ve dosyaya ozel yukleme izni basarili. Anonim erisim 403. Gecici test dosyasi temizlendi. Eski acik kopya/bagli kayit sayisi 0.
- Canli BLOB_PRIVATE_STORE_ID zaten tanimliydi; degistirilmedi. CRON_SECRET eksikti; 32 byte rastgele uretilip Vercel Production'a Secret olarak eklendi. Deger repoya/loga/sohbete yazilmadi.
- Onceki 344 otomatik test, izole SQL migration/butunluk testleri, TypeScript ve production build basariliydi. Yeni HTTP test betigi lint ile dogrulandi; yalniz onceki draft-list-controls.tsx:35 uyarisi kaldi.

## Yayin Sinirlari
Canli veritabanina bu bilgisayardan baglanti yok; gizli DIRECT_URL Vercel ortaminda mevcut. Migration'lar normal Vercel production build adiminda uygulanir ve build logundan dogrulanir. Uc migration eklemelidir; Product/WarehouseStock/siparis/fatura verilerini yeniden yazmaz. Main'e yalniz izole makine dalindaki degisiklikler gonderilir; ana calisma klasorundeki ilgisiz degisiklikler korunur.

Gercek cok baglantili PostgreSQL yuk/eszamanlilik testi ayri test veritabani olmadigi icin yapilmadi; kullanici izole testlerle devami onayladi. Canliya ornek makine, ariza veya stok kaydi eklenmeyecek.

## Sonuc
Yayin ve son kontrollerin sonucu bu dosyada teslimden once guncellenir.
