# Konsinye Makineler: Dosyalar ve Bildirimler

Yayin hazirligi ve sonraki gercek HTTP yukleme kabul testi: `docs/consignment-machines-release.md`. Asagidaki tarayici yukleme acigi ilk test turunun kaydidir; gercek Server Action/multipart yukleme, oturum ve indirme testi sonraki raporda dogrulandi.

## Durum
Gelistirme `codex/consignment-machines` dalindadir. Canli veritabani, depolama, main veya production deployment degistirilmedi. Kullanici ayri test PostgreSQL olmadigini belirterek izole testlerle devam edilmesini onayladi.

## Eklenenler
- `MachineAttachment`: makine / opsiyonel ariza baglantisi, orijinal dosya adi, ozel depolama yolu, MIME, boyut, SHA-256 ve yukleyen kullanici. Ekler degistirilemez / fiziksel silinemez; kapali arizaya ek belge eklenebilir ancak ariza kaydi degismez.
- `MachineAlertConfig`: acik ariza gunu (3), bekleyen transfer saati (24), serviste bekleme gunu (7), garantiye kalan gun (30). Surum kontrolu, veritabani sinirlari ve AuditLog kaydi.
- Mevcut `Notification` modeline nullable unique `dedupeKey`; mevcut bildirimler korunur. Ayni kullanici/olay icin tek kayit, okundu bilgisinin korunmasi, cozulen veya yetki kapsami disina cikan bildirimlerin RESOLVED yapilmasi.
- Makine islemlerinden sonra bildirim taramasi. Sayfa acilisinda ve manuel yenilemede kullaniciya ait kontrol. Bildirim hatasi basarili makine islemini basarisiz gibi gostermez; takip referansli uyari verir.
- Bildirim yenileme kullanici satir kilidi altinda guncel rol/izin ve otel atamalarini tekrar okur. Merkez geneli ile atamali sorumlu kapsami ayridir; otel/ sube hesaplarina merkez bildirimi acilmaz.

## Dosya Kurallari
Mevcut StorageService / Vercel Blob / yerel gelistirme deposu kullanilir. Production ve uzak depoda BLOB_PRIVATE_STORE_ID olmadan yukleme reddedilir; public Blob fallback kullanilmaz.

PDF/JPG/PNG/WebP; icerik imzasi, uzanti ve MIME eslesmesi; dosya basina 10 MB, bir istekte en fazla 5 dosya / toplam 20 MB. SVG, HTML ve yurutulebilir dosyalar kabul edilmez. Bu kontroller antivirus taramasi degildir.

Tum dosyalar onceden dogrulanir. Kayit / depolama hatasinda o istekte kaydedilen dosyalar temizlenir; temizleme hatasi guvenli loga yazilir ve sonradan uzlastirma gerekebilir. Dosya yolu istemciye verilmez. Okumada boyut/hash kontrolu, cache kapatma, nosniff ve sandbox basliklari vardir. PDF indirilir; resimler yetkili endpoint ile onizlenir.

Merkez tam goruntuleme yetkisi tum dosyalari kapsar. Atamali otel sorumlusu hem makinenin guncel oteline hem arizanin bildirildigi otele yetkili olmali. Genel makine belgeleri onceki otel bilgisini icerebileceginden bu kisitli role gosterilmez.

## Endpoint ve Ekran
- `GET /api/machines/attachments/[id]`: guncel oturum, machines.view, rol ve otel kapsami; `?preview=1` yalniz resimler icin.
- `GET /api/cron/machine-alerts`: en az 32 karakter CRON_SECRET ile Bearer dogrulamasi. Eksik / yanlis anahtar 401. Proxy istisnasi yalniz bu tam yol icindir; genis bir API istisnasi yoktur.
- Mevcut makine detayi ve ariza/bakim kaydinda dosyalar; ayni sayfada kullaniciya ozel Makine Bildirimleri / Okundu ve yetkili merkez yoneticisi icin esik ayarlari.
- Server Actions: machineFileAction, machineAlertAction, readMachineAlert, refreshMyMachineAlerts. Sunucu servislerinde tekrar yetki denetimi.
- `vercel.json`: gunluk `0 3 * * *` UTC kontrolu. Saatlik garanti verilmez; islem/sayfa yenilemesi daha erken gunceller. Cron basarisiz olursa sonraki calisma veya sayfa yenilemesi yeniden degerlendirir; anlik e-posta/WhatsApp gonderilmez.

## Dogrulama Sonuclari
- 344 otomatik test basarili; onceki moduller dahil. Ozel depo zorunlulugu, MIME/icerik sahteciligi, dosya boyutu, depolama/DB hatasinda dosya temizligi, olay anahtarlari, tam esik sinirlari, yetki kapsami ve cron anahtari test edildi.
- Uc migration izole PGlite'da sirayla uygulandi. Ek metadata append-only, farkli makinenin arizasina baglama korumasi, esik sinirlari ve Notification dedupe unique index mevcut.
- Yerel HTTP: eksik/yanlis cron anahtari 401; gecerli anahtar 200. Tekrar taramada toplam bildirim 3 olarak kaldi; READ bilgisi korundu. Oturumsuz dosya istegi login'e yonlendi.
- Tarayici: gercek depo girisi; bir bildirim, Okundu ve yenilemede korunmasi. Gercek yerel dosyanin resim onizlemesi (naturalWidth 236) ve indirilmesi basarili.
- Atamali Otel A sorumlusu kendi makine/ariza/dosyasini gordu; Otel B sorumlusu ayni dosyaya dogrudan istekte dosya bulunamadi cevabi aldi, makine ve bildirim listesi bos kaldi.
- Yukleme arayuzunde dosya secici iki denemede de dosyayi forma aktarmadi (tarayici araci sorunu / files listesi bos). Bu nedenle tam tarayici yuklemesi basarili raporlanmadi. Sunucu dosya kayit/geri alma katmani otomatik testlerle dogrulandi; yayin oncesi gercek manuel yukleme kabul testi gerekir.
- TypeScript / production build basarili; lint 0 hata. Lint'te onceki draft-list-controls.tsx:35 uyarisi korunur.

## Yayin Oncesi
1. Migration/yedek on kontrolu ve ayri yayin onayi. Canli migration uygulanmadi.
2. Ozel Blob store ve kimlik dogrulamasi: BLOB_PRIVATE_STORE_ID ve mevcut saglayicinin token/OIDC kurulumu. Bu sprint canli Blob erisimini denemedi.
3. Vercel production CRON_SECRET rastgele/en az 32 karakter olarak tanimlanmali; deger sohbete veya repoya yazilmamali. `.env.example` yalniz bos yer tutucu icerir.
4. Yayindan sonra gorevin kayitli oldugu, yetkisiz istegin reddedildigi ve gercek ozel dosyanin anonim acilmadigi dogrulanmali.
5. Gercek PostgreSQL cok baglantili / yuk testi yapilmadi. PGlite socket test adaptoru ve pgBouncer uyumluluk modu bunun yerine gecmez.
6. Dosya seciciyle manuel yukleme testi tamamlanmadan tam production kabul verilemez. Kapsamli servis raporlari ve tum eski otel dislama ekranlarinin denetimi ayri kalan islerdir.

## Resmi Gorev Referanslari
- https://vercel.com/docs/schedules/cron-jobs/manage-cron-jobs
- https://vercel.com/docs/schedules/cron-jobs/usage-and-pricing

## Degisen Alanlar
Prisma semasi ve `20261211140000_machine_files_alerts` migration; machines file-domain/file-storage/file-service, alert-domain/alert-service ve testleri; API dosya/cron route'lari; machines actions/page ve machine-files-alerts bileseni; proxy tam-yol gorev istisnasi; vercel.json; .env.example; izole test ve SQL dogrulama scriptleri; bu rapor.
