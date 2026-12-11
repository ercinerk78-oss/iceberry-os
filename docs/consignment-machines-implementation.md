# Konsinye Makineler: Sprint 1 + Sprint 2/3 Çekirdek Teslimi

Arıza ve bakım için sonraki geliştirme ve test raporu: `docs/consignment-machines-service.md`. Bu belge ilk çekirdek teslimin kapsamını kaydeder; kalan işler listesindeki arıza/bakım çekirdeği yeni raporda ele alınmıştır.

## Durum
Geliştirme ayrı `codex/consignment-machines` dalında. Production migration, kayıt ekleme veya deployment yapılmadı. Mevcut ana çalışma klasöründeki ilgisiz değişiklikler korunuyor.

## Değişen Dosyalar
- `prisma/schema.prisma`
- `prisma/migrations/20261211100000_consignment_machines/migration.sql`
- `src/lib/machines/domain.ts`
- `src/lib/machines/domain.test.ts`
- `src/lib/machines/service.ts`
- `src/app/warehouse/machines/page.tsx`
- `src/app/warehouse/machines/actions.ts`
- `src/app/warehouse/machines/export/route.ts`
- `src/components/machines/machine-forms.tsx`
- `src/lib/permissions.ts`, `src/proxy.ts`
- `src/lib/navigation.ts`, `src/lib/navigation.test.ts`
- `src/messages/tr.json`, `src/messages/en.json`
- `scripts/verify-machine-postgres.mjs`
- `docs/consignment-machines-sprint-1.md`
- Bu teslim raporu.

## Yeni Modeller
- MachineAsset: bağımsız demirbaş, sabit kod, benzersiz opsiyonel seri, ayrı teknik durum/konum, mevcut Branch/Warehouse referansları, tarihler, açıklama, sürüm.
- MachineTransfer: kaynak/hedef konum snapshotı, gerekçe, çıkış/teslim/iptal, oluşturan/onaylayan kullanıcı.
- MachinePlacement: başlangıç/bitiş aralığıyla konum geçmişi.
- MachineActivityLog: kullanıcı, gerekçe ve önceki/yeni değerleri saklayan eklemeli günlük.
- MachineTechnicalStatus, MachineLocationType, MachineTransferStatus enumları.
- Yeni para alanı yok; onarım maliyeti sonraki aşamada Decimal ile eklenmeli.

## Ekranlar ve İşlemler
- `/warehouse/machines`: sayaçlar, otel/şehir/kod/marka/model/teknik durum/konum filtreleri; masaüstü tablo, mobil liste.
- Aynı sayfada seçilen makinenin detay, konum geçmişi, transfer geçmişi ve işlem günlüğü.
- Makine ekleme, temel bilgi düzenleme ve gerekçeli teknik durum güncelleme.
- CSV/XLSX içe aktarma, düzenlenebilir önizleme, 100 kayıt sınırı, tamamı başarılıysa tek transaction ile ekleme. Mevcut kayıtları güncellemez. Yinelenen kod/seri işlemi geri alır.
- Mevcut oteller, mevcut depolar, harici servis veya geçici konum seçimi.
- Transfer başlatma, teslim onayı ve gerekçeli iptal; otelden otele dahil tüm konum türleri arasında hareket.
- Transfer başlarken hedef aktif konum olmaz. Makine ve açık yerleşim Transferde olur. Teslim hedefi, iptal kaynak snapshotını güncel konuma getirir. Teknik durum değişmez.
- Aktif transfer varken ikinci transfer, teknik durum değişimi ve bilgi düzenleme engellenir.
- Envanterden çıkarılan kayıt silinmez, kodu tekrar kullanılamaz.
- `/warehouse/machines/export`: yetki kapsamı ve seçili filtrelerle CSV envanteri.
- `?history=transfers`: merkez kullanıcıları için CSV transfer geçmişi.
- `?template=1`: CSV içe aktarma başlık şablonu.
- Mutasyonlar REST endpointi değil yetki kontrollü Next.js Server Actions: `saveMachine`, `previewMachineImport`.

## Yetkiler
| Kullanıcı | Görüntüleme | İşlem |
|---|---|---|
| Depo Sorumlusu | Tüm makineler | Varsayılan yönetim |
| Genel Müdür | Tüm makineler | Varsayılan salt okunur |
| Operasyon Müdürü | Tüm makineler | Varsayılan salt okunur |
| Yetki verilmiş merkez şube sorumlusu | BranchUser ile bağlı otellerin güncel makineleri | Yok |
| Otel / şube hesabı | Merkez ekranına erişemez | Yok |

`machines.view` ve `machines.manage` izinleri hem sunucuda hem proxy/menüde denetlenir. Genel Müdür/Operasyon Müdürüne yönetim ancak ayrıca izin verilirse açılır. Diğer merkez rollerine manage alanı yanlışlıkla verilse de mutasyon açılmaz. Sınırlı merkez sorumlularına diğer otellerin transfer/işlem geçmişi raporu açılmaz.

## Veritabanı Güvenceleri
- Kod ve seri tekilliği; seri için trim/büyük harf karşılaştırmalı ek unique index.
- PostgreSQL sequence ile otomatik kod. Manuel içe aktarma kodlarıyla çakışma kontrolü.
- Tek açık transfer ve tek açık yerleşim için partial unique index.
- Konum türü/otel/depo tutarlılığı ve tarih aralığı CHECK kısıtları.
- Makine kodunun değişmesi ve makine/history silinmesi trigger ile engellenir.
- Kapanmış transfer/yerleşim değiştirilemez; günlük append-only.
- Serializable transaction, satır kilidi, sürüm denetimi.
- Product, WarehouseStock, StockMovement, FranchiseOrder, Shipment veya fatura yazımı yok.

## Test Sonuçları
- Prisma validate ve istemci üretimi başarılı.
- TypeScript başarılı.
- 328 test başarılı. Dört yeni test grubu konum/durum ayrımını, geçersiz/çakışan geçişleri, varsayılan yetkileri ve stok/finans izolasyonunu kapsıyor.
- Lint: 0 hata; `draft-list-controls.tsx` dosyasındaki 1 önceden mevcut uyarı kaldı.
- Production build başarılı; production migration adımı yerel ortamda atlandı.
- İzole PGlite/PostgreSQL testi: eklemeli migration, kod/seri tekilliği, tek açık transfer/yerleşim, otel FK konumu, değişmez kimlik/tarihçe ve eklemeli günlük başarılı. Canlı bağlantı kullanılmadı.
- Yerel, boş PGlite TCP veritabanında gerçek giriş formuyla depo test kullanıcısı: makine oluşturma, depodan otele transfer, teslim, teknik durumu arızalıya alma, ikinci transfer ve iptal başarılı. Sayaçlar ve konum/işlem geçmişi güncellendi; teknik durum transferde korundu.
- Aynı yerel ortamda genel müdür salt okunur ekranı gördü; şube kullanıcısı doğrudan URL ile erişimde `/unauthorized` sayfasına yönlendirildi.
- Mobil ekran görüntüsü incelendi; konsinye makine formu ve konum geçmişi dar ekranda görüntülendi. Fiziksel Android/iPhone cihaz testi yapılmadı.
- PGlite socket tek bağlantılı test adaptörüdür. İlk girişte seed istemcisinden kalan prepared statement çakışması test başlatıcısında DEALLOCATE ALL ile giderildi. Bazı arka plan/prefetch isteklerinde bağlantı sınırı hataları görüldü. Bu ortam tam PostgreSQL yük/eşzamanlılık veya dışa aktarma uçtan uca testi yerine geçmez.
- Gerçek PostgreSQL ağ bağlantısında eşzamanlı istek, kapsamlı içe/dışa aktarma ve otel atamalı merkez sorumlusu tarayıcı testleri henüz yapılmadı.

### Yerel Test Ortamını Tekrarlama
`scripts/start-machine-sandbox.mjs` yalnız `127.0.0.1:54329` üzerinde boş, bellek içi veritabanı oluşturur; uygulamayı `127.0.0.1:3002` üzerinde başlatır. Canlı bağlantı adresi parametresi kabul etmez. Kapanınca örnek veriler kaybolur. Uygulama bağımlılıklarına test veritabanı paketi eklenmez.

1. Ayrı bir geçici klasöre `@electric-sql/pglite@0.6.3` ve `@electric-sql/pglite-socket@0.3.3` kurulur.
2. `MACHINE_SANDBOX_RUNTIME`, o klasörün `node_modules` yoluna ayarlanır.
3. `prisma migrate diff --from-empty --to-schema-datamodel prisma/schema.prisma --script --output tmp/machine-sandbox/schema.sql` ile yalnız yerel şema çıktısı hazırlanır.
4. Yerel production build sonrasında `node --import tsx scripts/start-machine-sandbox.mjs` çalıştırılır.
5. `warehouse@machine.test`, `general@machine.test`, `branch@machine.test` hesapları ve o çalıştırmaya özel rastgele parola terminalde gösterilir. Bunlar yalnız örnek hesaplardır; canlıya taşınmaz.

## Otel Ayrımı Kontrolü
Makine seçiminde mevcut HOTEL/HOTEL_KIOSK konsepti ve doğrulanmış otel adları yeniden kullanıldı. Sağlık puanı, şube ciroları ve royalty ekranlarında mevcut dışlama yardımcıları bulundu; bunların verileri değiştirilmedi. Tüm eski denetim/performans ekranlarının üretim verileriyle kapsam kontrolü tamamlanmış sayılmıyor.

## Yayından Önce
1. Ayrı test PostgreSQL bağlantısı sağlanmalı; migration orada uygulanmalı.
2. Depo ve merkez test kullanıcılarıyla oluşturma, transfer, teslim, iptal ve yetkisiz erişim akışları doğrulanmalı. Gerçek 30 makine adına sahte kayıt eklenmemeli.
3. Mevcut özel Role.permissions dizileri için yeni izinler kontrollü tanımlanmalı. Varsayılan rol haritası özel izin dizilerini sessizce genişletmez.
4. Yetki seti değişen kullanıcıların oturumları yeniden giriş isteyebilir; yayın zamanı bildirilmelidir.
5. Production yedeği ve migration ön kontrolünden sonra ayrıca yayın onayı alınmalı. Bu dal main'e birleştirilmedi ve production'a gönderilmedi.

## Kalan İşler
Arıza/bakım ve onarım maliyeti; fotoğraf/belge için mevcut özel depolama entegrasyonu; bildirimler ve yönetilebilir eşikler; tekrarlayan arıza/çalışılamayan süre raporları; yetkili tarihçe düzeltme işlemi; tüm eski otel dışlama yüzeylerinin uçtan uca kontrolü. İçe aktarma güncel envanter ekler, eski konum/arıza tarihçesi ithal etmez. Gelişmiş metadata düzenleme, dönemsel performans ve servis raporları sonraki sprintte tamamlanmalıdır.
