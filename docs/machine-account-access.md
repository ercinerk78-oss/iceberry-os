# Hesaba Ozel Konsinye Makine Yonetimi

Genel Mudur rolunu birden fazla hesap kullaniyor. Kullanicinin talebi kendi hesabina yonelik oldugundan ortak rol izinleri genisletilmedi.

- User.machineManagementAccess: varsayilan false, eklemeli migration. Migration hicbir hesaba kendiliginden izin vermez.
- Yalniz GENERAL_MANAGER rolu bu bayrakla machines.view ve machines.manage kazanir. Diger roller ve sube hesaplari bayrak yanlislikla true olsa bile yeni yetki kazanmaz.
- Mevcut userOrderPermissions hesaplama yolu kullanildi; login, currentUser ve bildirim servisinde ayni izin hesabi gecerli.
- Kullanici yonetiminde yalniz aktif/arşivlenmemis Genel Mudur hesaplarinda ayri izin formu bulunur. Mevcut kullanici bilgileri, sube atamalari veya ortak rol izinleri degistirilmez.
- Sunucu eylemi users izni ister; hedefin aktif GENERAL_MANAGER oldugunu ve onceki bayrak degerini kontrol eder. Islem ve AuditLog tek transaction'da, sessionVersion artirilarak kaydedilir.
- Hesap baska role gecirilirse makine yonetim bayragi temizlenir. Yetki degisimi sonrasi yeniden giris gerekir.
- Makine ekleme/duzenleme, teknik durum, transfer, ariza/bakim ve dosya islemleri mevcut machines.manage sunucu denetimini kullanir. Ayni izinle mevcut kategori/bildirim esigi yonetimi de Genel Mudur hesabina acilir.

## Kontroller
348 otomatik test, TypeScript ve production build basarili. Lint 0 hata, onceki draft-list-controls.tsx:35 uyarisi devam ediyor.

Izole gercek HTTP testi: Genel Mudur test hesabi izin kapaliyken basladi; kullanici yonetim eylemiyle yalniz bu hesaba izin verildi, audit olustu, tekrar giristen sonra dosya yukleme basarili oldu. Ayni roldeki ikinci test hesabi false/salt okunur kaldi ve yazma istegi reddedildi. Oturum kimlik etiketinin izin degisince gecersiz oldugu test edildi.

Canli izin degisikligi ayri olarak yalniz "Genel Mudur" adli hesaba yapilmalidir; "Yonetim Asistani" hesabi veya ortak Genel Mudur rol izinleri degistirilmemelidir.
