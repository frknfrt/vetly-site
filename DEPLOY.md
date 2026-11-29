# Vitrin yayını (deneme kaydı)

## Engel: yayın yöntemi bu depoda yok

29 Kasım 2026'da canlıdaki `vetly.com.tr` sayfaları önceden işlenmiş (sayfa başına ayrı, dolu HTML) olarak
sunuluyordu. Bu deponun `npm run build` çıktısı ise tek ve boş bir `index.html`'dir. **`dist/` klasörünü olduğu gibi
yüklemeyin.** Önce canlı siteyi yayınlayan kişiden şunlar öğrenilmeli:

- Ön işleme (prerender) adımı hangi araçla, nerede yapılıyor?
- Dosyalar sunucuya nasıl aktarılıyor, mevcut `.htaccess` ne içeriyor?
- Canlıdaki sürüm hangi commit'ten üretildi (depoda olmayan değişiklik var mı)?

## Derleme

```
npm ci
npm run build
```

Üretim derlemesinde ücretli kayıt formu **kapalıdır**; yerine deneme çağrısı ve iletişim bilgisi görünür. Online
ödeme açıldığında `VITE_SIGNUP_CHECKOUT_ENABLED=true` ile derlenir.

## Yayın sırası (her adım onay gerektirir)

1. Canlı dosyaların ve `.htaccess` dosyasının yedeğini alın.
2. `http` ve `www`siz adresi `https://www.vetly.com.tr` adresine yönlendirin (`deploy/htaccess.example`).
3. Aynı pencerede uygulama sunucusunda `VETLY_SITE_ORIGIN=https://www.vetly.com.tr` yapıp servisi yeniden başlatın.
   Yönlendirme ile bu ayar arasında kalan sürede vitrindeki paket listesi ve kayıt çalışmaz.
4. Yeni derlemeyi mevcut yayın yöntemiyle yükleyin.
5. Doğrulayın: `/`, `/deneme`, `/gizlilik-politikasi`, `/kullanim-sartlari` 200; `http://` ve `www`siz adres 301.

## Yayından önce hukuk onayı gereken metinler

Bu depoda yeni hukuki metin yazılmadı. Gizlilik Politikası ve Kullanım Şartları'nda şunlar eksik; metni ve onay
ifadesini yetkili kişi belirlemeli:

- Deneme koşulları: süre (14 gün), ücretsiz oluşu, süre bitiminde erişimin kapanması, verilerin saklanma süresi ve
  silinme talebi, bir telefonla tek deneme.
- Deneme formunda toplanan veriler: ad soyad, cep telefonu, e-posta, klinik adı, il, **Veteriner Hekimler Odası
  sicil numarası**, onay zamanı ve IP adresi; toplama amacı, hukuki sebebi ve saklama süresi (tamamlanmayan
  kayıtlar dahil).
- Doğrulama SMS'i, karşılama ve deneme hatırlatma SMS/e-postalarının gönderimi (hizmet mesajı / ticari ileti ayrımı).
- Formdaki tek onay kutusu hem Kullanım Şartları'nı hem KVKK Aydınlatma Metni'ni "kabul" ettiriyor; aydınlatma ile
  rızanın ayrılması gerekip gerekmediği değerlendirilmeli.

## Ücretli satın alma (ayrı onay)

Ücretli form yalnız `VITE_SIGNUP_CHECKOUT_ENABLED=true` ile derlenince görünür. Açmadan önce uygulama tarafındaki
adımlar tamamlanmalıdır (iyzico canlı anahtarları, geri dönüş adresi, sunucudaki ödeme engelinin kaldırılması,
KDV dahil yayımlanmış paket sürümleri, mesafeli satış ve iade metinleri).

Dönüş adresleri: `/?kayit=basarili`, `/?kayit=beklemede`, `/?kayit=hata`.
