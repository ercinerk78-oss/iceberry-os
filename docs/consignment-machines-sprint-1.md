# Konsinye Makineler: Sprint 1 Analizi ve Uygulama Sınırı

## Mevcut Yapı
- Branch içinde ownershipType, concept, conceptType ve BranchConcept ilişkisi var. HOTEL/HOTEL_KIOSK değerleri ve doğrulanmış otel adları mevcut ortak uygunluk yardımcılarıyla tanınıyor. Yeni şube tipi veya otel kartı oluşturulmayacak.
- Warehouse mevcut fiziksel depo kaynağı. Product, WarehouseStock, FranchiseOrder ve Shipment tüketim ürünlerine ait; makine hareketleri bu tablolara yazılmayacak.
- Mevcut şemada konsinye fiziksel makine kimliği/yerleşimi/transferi yok. AcademyMediaAsset eğitim içeriği; demirbaş olarak yeniden kullanılamaz.
- Kullanıcı izinleri permissions.ts ve Edge proxy içinde eşleniyor. BranchUser merkez sorumlularının otel kapsamını sınırlamak için yeniden kullanılabilir.
- Özel dosya depolama ve bildirim altyapısı mevcut. Dosya ve arıza/bildirim işlevleri sonraki sprintte mevcut altyapıya bağlanacak; yeni herkese açık dosya deposu kurulmayacak.
- Sağlık puanı ve royalty ortak otel dışlama kurallarını kullanıyor. Makine verileri bu hesaplamalara kaynak yapılmayacak. Bütün ciro/denetim ekranlarının kapsam denetimi ayrıca raporlanmalı; kontrol edilmemiş ekranlar doğrulanmış sayılmamalı.

## Sprint 2 ve 3 Çekirdeği
- Bağımsız MachineAsset, MachineTransfer, MachinePlacement ve MachineActivityLog.
- Kalıcı ve tekrar kullanılmayan kod, opsiyonel benzersiz seri, ayrı teknik durum/fiziksel konum.
- Ekleme/düzenleme, önizlenip düzenlenebilen toplu CSV/XLSX kayıt; mevcut kayıtları güncellemez veya silmez.
- Otel/depo/servis/geçici konuma transfer; teslimden önce hedef aktif konum değildir. Başlatma, teslim ve iptal transaction ve sürüm kontrolüyle korunur.
- Tek açık transfer ve tek açık yerleşim PostgreSQL kısmi unique index ile korunur. Kodun değişmezliği ve tarihçe silme engelleri veritabanında uygulanır.
- Depo Sorumlusu yönetim; Genel Müdür ve Operasyon Müdürü varsayılan görüntüleme. Yetki verilen merkez sorumlusu yalnız BranchUser ile bağlı otelleri görür. Otel/şube hesapları merkeze erişemez.
- Türkçe liste, filtre, sayaçlar, detay/tarihçe, CSV raporu; normal ürün stoklarına veya faturalara yazma yok.

## Yayın Kapısı
Migration yalnız yerel/izole test ortamında denenir. Production migration/deploy yapılmaz. Testler, lint, TypeScript ve build doğrulandıktan sonra kontrollü yayın için ayrı onay gerekir. Canlı veri veya gerçek 30 makine adına sahte kayıt üretilmez.

## Sonraki Aşamalar
Arıza/bakım modelleri ve açık arıza güvenliği; özel dosya yükleme; yönetilebilir bildirim eşikleri ve tekrar önleme; tam servis/arıza raporları; yetkili tarihçe düzeltme ekranı. Teknik durum bu çekirdekte kullanıcı tarafından gerekçeli güncellenir; otomatik arıza kapatma henüz yok.
