# Pazarlama Plani

- Route: `/marketing-plan`. Sube menusunde royalty hesaplamasinin altindadir.
- Kaynak: Iceberry 2027 Pazarlama Ajandasi.xlsx, iki sayfa. 35 etkinlik ve 12 aylik kampanya kalemi aktarildi. Tarihler degistirilmedi; kaynakta formul veya birlestirilmis hucre yok.
- Yillik ajanda: Tarih, Gun (tarihten turetilir), Gun/Etkinlik, Kategori, One Cikan Urun, Kampanya/Iletisim Fikri, Uygulama Notu, Oncelik.
- Aylik plan: Ay, Sezon, Ana Urun Odagi, Ana Kampanya Onerisi, Operasyon/Pazarlama Aksiyonu.
- Yil/ay secimi ve Turkce arama. Duzenleme ve yeni kalem girisi modal ile yapilir. Genis Excel tablosu mobilde kendi icinde yatay kayar.
- Veri modeli: MarketingPlanEntry. Yeni migration tabloyu ve 47 kaynak kaydini olusturur; mevcut tablolari degistirmez. Sonraki sayfa acilislarinda seed veya sifirlama yapilmaz.
- Mevcut operations izniyle goruntulenir. Duzenleme yalniz Genel Mudur ve Operasyon Muduru hesaplarindadir. Sunucu ve proxy izin kontrolu kullanilir; yeni bir ortak rol izni verilmez.
- Kayitlar version kontroluyle guncellenir. Audit kaydi ayni transaction icindedir. Eski surum, gecersiz tarih ve baska yila tasima reddedilir.
- Yerel izole test: 47 kaynak satiri Excel ile alan alan eslesti; gercek giris, etkinlik/aylik plan olusturma, guncelleme, eski surum reddi, tarih kontrolu, sube kullanicisi yazma reddi ve anonim yonlendirme test edildi.
- Tarayici: Masaustu 1440x900 ve mobil 390x844; kaydet/duzenle/yenile, arama ve ay filtresi kontrol edildi.
- Kompakt masaustu gorunumu: 1024, 1366 ve 1920 px genisliklerde iki tabloda da scrollWidth=clientWidth dogrulandi. Sutunlar yuzdeliktir; uzun metinler iki satir ozetlenir, tiklaninca acilir. Mobil kaydirma ve duzenleme modali korunur. Yalniz sunum degisiklidir; veri veya migration degisikligi yoktur.
- Orijinal Excel degistirilmedi. Uygulama kayitlari canliya gecildikten sonra PostgreSQL'de saklanir; Excel'e cift yonlu otomatik yazma yapilmaz.
