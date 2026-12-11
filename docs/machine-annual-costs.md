# Yillik makine masraflari

- Konsinye Makineler ekraninda yil secilerek makine bazinda onarim, planli bakim ve toplam masraf gorulur. Makine detayi aciksa rapor yalniz o makineyi gosterir.
- Mevcut ariza/bakim sonucundaki maliyet ve para birimi kullanilir; yeni bir muhasebe veya stok hareketi olusturulmaz. Migration gerekmez.
- Takvim yili Europe/Istanbul saat diliminde onarim tarihiyle belirlenir. Onarim tarihi olmayan sonuclanmis kayitlarda kapanis tarihi kullanilir. Acik kayitlar toplama girmez.
- Onarildi ve kapatildi asamalarindan gecen ayni servis kaydi bir kez sayilir. TL, EUR ve USD ayri toplanir; kur donusumu yapilmaz. Hesaplama Decimal ile yapilir.
- Bos maliyet sifir varsayilmaz; eksik maliyet sayaci gosterilir. Garanti kapsaminda ucretsiz islem icin 0 girilebilir.
- Mevcut makine/otel yetki kapsami hem makine sorgusuna hem masraf kayitlarina uygulanir. Filtreler korunur.
- Maliyet mevcut servis formunda sonuclandirma sirasinda girilir. KDV bilgisi mevcut servis modelinde yoktur; rapor kaydedilen tutari aynen gosterir, KDV dahil/haric oldugunu varsaymaz.
- Izole testler: ondalik hassasiyet, mukerrer kayit, yil degisimi, para birimi ayrimi, bos/sifir maliyet ve acik kayitlar.
