# Kasim 2026 aylik denemesi

- `/operations/health?month=2026-11` mevcut Kasim cirolarini ve hedeflerini yeniden okur. 2027 oncesinde varsayilan deneme donemidir.
- Yalniz bu donemde DRAFT ve SUBMITTED cirolar denemeye dahil edilir. REJECTED kayitlar alinmaz. Kayitlar onaylanmaz veya degistirilmez.
- Tek aylik hedef/ciro orani kullanilir. Tedarik ve portal kaynaklari 1 Kasim - 1 Aralik Turkiye saati araligindadir. Otel ve kullanici kapsam sinirlari korunur.
- Manuel girisler mevcut revision=0, TEST_DRAFT akisinda saklanir. Resmi iki aylik degerlendirme healthPeriod(..., allowTrial=false) ile Kasim 2026'yi kabul etmez.
- Ocak 2027 ve sonrasi donemler iki ayliktir; yalniz onayli/kilitli cirolar kullanilir. Kasim denemesi bu donemlere tasinmaz.
- Eksik veri sifir puan degildir. Gecerli kapsam %80 altindaysa genel puan uretilmez; kriter puanlari gorunur. Tedarik cezasi ve kesinlestirme kapali kalir.
- Kasim denemesinde dogrulanmis tedarik test puani toplam puana mevcut %8 agirlikla katilir. Eksik/veri sorunu olan kaynaklarda puan uretilmez. Resmi donemlerde shadow davranisi degismez; herhangi bir ceza/gorev olusturulmaz.
- Testler: aylik tarih siniri, deneme izin bayragi, resmi donem korumasi, canli kaynak yeniden okuma, onay bekleyen/taslak verinin yalniz denemede kullanimi.
