# Vercel depolama ve deployment kontrolu

Tarih: 8 Aralik 2026. Production ve veriler degistirilmedi.

## Vercel panelinden dogrulananlar

- Aktif production: `e1e55392`, Ready, 4 Aralik; build suresi 1 dakika 54 saniye.
- Proje deployment listesinde 11 Ready kayit goruldu. Bu tum zamanlarin deployment sayisi degildir.
- Resources ekraninda 96 Function, 85 static asset ve 1 routing middleware var.
- Boyuta gore azalan siralamada en buyuk Function girdileri 36,7 MB.
- PDF onizleme Function girdisi 34,9 MB; middleware 282 kB.
- Runtime Node.js 24.x; normal Function bolgesi IAD1.
- Takimin son 30 gunluk Usage ekraninda Deployment Storage ve Functions Storage 0 B gosteriliyor.
  Bu, aktif deployment dosyalarinin gercekte sifir bayt oldugunu kanitlamaz.
- Retention: canceled, errored, pre-production ve production icin 30 gun.
- Recently Deleted ekraninda retention kaynakli silinmis kayitlar var. Hicbiri geri yuklenmedi veya silinmedi.
- Git deposu bagli; ek Deploy Hook yok. Ignored Build Step: Automatic.
- `e056236` hatali deployment kaydi incelenen aktif ve silinmis listelerde bulunamadi.
  Orijinal Vercel build logu dogrulanamadi. Git gecmisindeki `60f9d418` header tuple
  duzeltmesi Ready durumda; bu kanit tek basina eski hatanin kesin nedenini ispatlamaz.

## Yerel optimizasyon ve olcum

- Next.js 16.4.6, Prisma 6.19.0, TypeScript 5.9.3.
- Yalniz `node_modules/.prisma/client/*.tmp*` dosyalari trace disina cikarildi.
- En buyuk yerel sikistirilmamis trace: 472.044.131 -> 90.750.563 bayt (%80,8 azalma).
- Benzersiz trace dosyalari: 496.772.884 -> 115.479.316 bayt.
- Bunlar Windows olcumleridir; Linux Vercel paketlerine veya faturaya dogrudan uygulanamaz.
- `.next` icinde yaklasik 4,82 GB eski gelistirme ciktisi bulunuyor. Bu dosyalar silinmedi;
  production trace'lerinde tespit edilmedi. Klasor toplami deployment boyutu olarak kullanilmamali.
- ExcelJS, pdf-lib, fontkit, SOAP ve shadcn kullanimlari mevcut. Paket veya is modulu kaldirilmadi.
- `.vercelignore` CLI yuklemelerinde yerel ciktinin ve ortam dosyalarinin gonderilmesini onler;
  tek basina Function tracing veya Git deployment filtresi degildir.

## Yeni kontroller

`scripts/audit-build-storage.mjs .next tmp/build-storage.json --check`:

- Eksik runtime dosyasi, test/rapor dosyasi veya gecici Prisma kopyasi trace'e girerse basarisiz olur.
- Siparis PDF fontlari ve logosunun ilgili trace'te kalmasini denetler.
- 150 MiB uzerindeki sikistirilmamis trace icin regresyon hatasi verir.
  Bu muhendislik esigidir; Vercel'in resmi Function limiti degildir.

`.github/workflows/quality-checks.yml`:

- Main hedefli pull request ve manuel calistirma icin hazirlandi; push tetikleyicisi yok.
- Node 24, kilit dosyasiyla kurulum, lint, test, build, TypeScript ve trace kontrolu calistirir.
- Gercek DB/API sirri kullanmaz; migration ve deployment calistirmaz.
- Eski inceleme calismasini iptal ederek gereksiz CI tekrarlarini azaltir.
- Linux runner sonucu ayri preview/PR kontrolunde dogrulanacak; bu rapor yerel kontrolu belgeler.
- Tek basina main'e dogrudan push/deploy engeli degildir. Zorunlu status check ve Vercel
  Deployment Checks ayarlari ayri onay ve yapilandirma gerektirir.

## Test sonuclari

- Ana calisma klasorunde 322 test basariliydi. Production commit'i uzerinden acilan temiz
  `codex/vercel-deployment-optimization` dalinda, diger bekleyen isler alinmadan 299 test basarili.
- Production build, sadece yerel sahte DB adresiyle basarili; production migration atlandi.
- `npm run typecheck` basarili.
- Lint: 0 hata; mevcut draft-list-controls.tsx icinde 1 navigation uyarisi.
- Workflow YAML yapisal olarak parse edildi; salt-okunur izin ve production disi ortam dogrulandi.
- Yerel HTTP kontrolu: login 200; 13 korumali route login'e yonleniyor.
- Giris sonrasi tum is akislari ve canli yukleme/indirme icin preview E2E henuz yapilmadi.

## Kalanlar ve onay siniri

1. Yalniz bu sprintin dosyalarini ayri inceleme dalinda hazirlamak; mevcut Ticimax ve diger
   bekleyen degisiklikleri bu sprintle birlikte yayinlamamak. Izole dal hazirlandi ve yerel
   build, TypeScript ve paket kontrolu basarili.
2. Erisim ve uygun izole ortam saglandiginda Linux preview build ve yetkili E2E testi.
3. Gerekirse main icin zorunlu kalite kontrolunu ayrica onaylatmak.
4. Kota tekrar yukselirse proje bazli Usage ile korunan deployment listesini birlikte incelemek.
   Su an retention kisaltmak veya deployment silmek icin kanitlanmis bir ihtiyac yok.

Main'e push, production deployment, retention degisikligi, veri silme, migration veya plan
yukseltme yapilmadi. Kota nedeniyle Pro'ya zorunlu gecis mevcut panelden cikarilamaz.
Sayfa hizi icin bundle boyutu tek basina yeterli olcum degildir; veri tabani gecikmeleri ve
oturumlu sayfa sureleri ayri olculmelidir.

Resmi kaynaklar:
- https://vercel.com/docs/deployment-storage
- https://vercel.com/docs/deployment-retention
- https://github.com/actions/checkout
- https://github.com/actions/setup-node
