# Vitrin yayını ve geri dönüş (VET-8)

Bu kılavuz vitrinin hosting operatörü ve uygulama VPS operatörü içindir. Canlı değişiklik için ayrı
onay gerekir. VET-9, VET-13 ve VET-14 kapanmadan kayıt CTA'sı, /deneme ve public TRIAL yayımlanmaz.
Kamuya açık ücretli checkout kapalı kalır. VET-13C ile birlikte yapılan sürüm geçişinde
[storefront ve backend kontrol listesi](docs/VET-8-LEGAL-INTEGRATION.md#coordinated-rollout-and-rollback-checklist) de uygulanır.

## 1. Mevcut hosting'i doğrula

29 Kasım 2026 denetiminde Güzel Hosting DNS kayıtları görüldü. Canlı ana sayfa ve iki yasal sayfa
ayrı içerik dolu HTML belgeleri sunuyordu. Bu deponun Vite derlemesi tek index.html üretiyor.
Yerel eski statik dışa aktarımın HTML özetleri canlıyla eşleşmedi. /deneme canlıda 404,
HTTP ve www'siz HTTPS adresleri yönlendirme yerine 200 dönüyor. Vitrin için GitHub Actions yayın
işi bulunmadı.

Yetkili hosting operatörü şu bilgileri teyit edip kayıt altına alır:

1. Panel türü, vetly.com.tr ve www için gerçek document root, TLS'in sonlandığı katman ve varsa CDN.
   cPanel kullanılıyorsa Domains ve File Manager ile, gizli dosyaları da göstererek doğrula.
2. Mevcut .htaccess, üst dizin kuralları, sertifika doğrulama yolu ve dosya izinleri.
3. Son canlı yayının aktarım aracı, kaynak commit'i, prerender komutu ile araç sürümü.
4. Hesapta desteklenen yedekleme ve geri yükleme yolu ile yetkili operatör.

public_html, SFTP veya panelden arşiv yüklemeyi doğrulama olmadan varsayma. Dist'i olduğu gibi
canlıya yükleme. cPanel geri dönüş özelliğinin kullanılabilirliği hosting hesabına bağlıdır.
[Backup Wizard](https://docs.cpanel.net/cpanel/files/backup-wizard/) · [Dosya geri yükleme](https://docs.cpanel.net/cpanel/files/file-and-directory-restoration-for-cpanel/)

## 2. Yedek al ve staging'de geri yükle

1. Canlı site ağacının anlık yedeğini web kökü dışında sakla. .htaccess dahil gizli kuralları,
   prerender HTML'i, iletişim içeriğini, robots.txt, sitemap.xml ve referanslı hashed asset'leri kapsa.
   Kaynak yol, saat, sahiplik/izinler ve arşiv SHA-256 değerini kaydet. Hosting dışındaki güvenli
   kopyayı doğrula.
2. Yetkili hosting yöntemiyle yedeği erişimi kısıtlı, boş ve canlıdan ayrı staging köküne geri yükle.
   Dosya envanteri ve SHA-256 değerlerini karşılaştır. Ana sayfa, yasal sayfalar ve mevcut asset'leri
   sorgula. Eski dışa aktarımı canlı yedeğin yerine kullanma.
3. Temiz kaynak commit'inden ödeme kapalı derleme al. Bash komutları:

   ```bash
   npm ci
   VITE_SIGNUP_CHECKOUT_ENABLED=false VITE_TRIAL_SIGNUP_ENABLED=false npm run build
   ```

   PowerShell için `$env:VITE_SIGNUP_CHECKOUT_ENABLED = 'false'` ve
   `$env:VITE_TRIAL_SIGNUP_ENABLED = 'false'` ayarla, ardından
   `npm ci` ve `npm run build` çalıştır. Canlıda doğrulanmış prerender adımıyla çıktıyı üret.
   Mevcut yasal ve iletişim içeriğini, canonical meta, sitemap ve robots.txt'yi karşılaştır.
   Yeni adayda ödeme düğmesinin görünmediğini kontrol et.
4. [Apache örneğini](deploy/htaccess.example) doğrulanmış hosting kurallarıyla staging'de birleştir.
   Örnek Apache 2.4, mod_rewrite, izinli .htaccess ve Apache'nin istemci TLS durumunu görmesi
   varsayımıyla çalışır. TLS edge'de sonlanıyorsa yönlendirmeyi o katmanda veya hosting'in güvenilir
   TLS bilgisiyle yap. İstemcinin gönderdiği X-Forwarded-Proto başlığına güvenme. Sertifika
   doğrulamasını ve mevcut hazır .html dosyalarını koru. /deneme SPA fallback'i onaya kadar
   yalnız erişimi kısıtlı staging provasında kullanılır.
5. HTTP apex, HTTP www ve HTTPS apex için yol ve sorgu parametreleri korunarak tek adımda 301
   doğrula. Canonical HTTPS www'de ek yönlendirme olmamalı. /deneme doğrudan ve yenilemede,
   mobilde, yasal sayfalarda, sitemap ve gerçek asset'lerde 200 beklenir. Bilinmeyen rota ve asset
   404 kalır. Staging'de aday siteyi kaldırmadan ayrı bir geri dönüş kökünde eski yedeği açıp aynı
   envanter ve HTTP kontrollerini çalıştır. Yeni ve eski hashed asset'leri geçiş süresince koru.

## 3. Onay sonrası koordineli geçiş

- Hosting provası, yedek, geri dönüş ve TRIAL önkoşulları kabul edilince değişiklik penceresi ve
  iki operatör belirlenir. Canonical hedef `https://www.vetly.com.tr` olarak korunur.
- Uygulama VPS operatörü mevcut sürümde `VETLY_SITE_ORIGIN=https://www.vetly.com.tr` ayarlar.
  Etkin ortam ayarı için yalnız mevcut backend servisini kontrollü yeniden başlatır. Yeni JAR veya
  migration uygulanmaz. Origin tek değerli olduğundan CORS ve hosting yönlendirmesi aynı
  pencerede kesintiyi en aza indirecek şekilde yapılır. Private API CORS kapsamı genişletilmez.
  [Backend işletim adımları](https://github.com/frknfrt/MyVet/blob/main/docs/deployment-automation.md)
- Önce 302 ile canonical zincirini, uygulama readiness'ini ve üç TRIAL OPTIONS isteğini doğrula.
  `https://www.vetly.com.tr` için 200 ve tam Access-Control-Allow-Origin, ilgisiz origin için 403
  beklenir. Ana sayfa, legal ve iletişim içeriği, asset ve checkout 503 sağlanınca 301'e geç.
  301 tarayıcılarda saklanabilir. Geri dönüşü staging'de doğrulamadan kalıcı yönlendirmeyi açma.
- Onaylı prerender adayını gerçek yayın yöntemiyle kullan. Yalnız yetkilendirilmiş telefon ve
  e-posta kullanarak mobil kayıt ve SMS akışını doğrula. Ödeme kapalı kalır.

## 4. Geri dönüş

- 302 aşamasında sorun çıkarsa eski hosting ağacını ve .htaccess kurallarını doğrulanmış yedekten
  geri getir. VPS operatörü kayıtlı önceki origin'i geri yükleyip mevcut servisi yeniden başlatır.
- 301 sonrası geri dönüşte öncelik, doğrulanmış eski site içeriğini HTTPS www altında sunup
  www CORS ayarını korumaktır. Böylece önbelleğe alınmış yönlendirmeler de çalışır. Bu seçenek
  hosting staging'de denenmiş olmalı. Hedef veya önceki ayar belirsizse işlemi durdur.
- Geri dönüşte yedek dosya özetlerini, readiness, canonical davranış, üç preflight, ana/yasal
  sayfalar, iletişim bağlantıları, asset'ler ve checkout 503 sonucunu kontrol et.

## 5. VET-8 test kanıtı

| Kontrol | Sonuç | Kapsam |
| --- | --- | --- |
| Apache 2.4, yerel HTTP/TLS | 19/19 | Redirect ve query koruması, /deneme doğrudan/yenileme, hazır yasal HTML, asset/sitemap, 404, ACME yolu, arşiv ve .htaccess dahil hash ile geri dönüş |
| Spring CORS, canlı kaynak f6c68f1 | 33/33 | Önceki apex, hedef www ve geri dönüş. Üç TRIAL preflight ve private API; kimlik bilgisi ile origin sınırları |
| Yerel mobil vitrin | Geçti | Ödeme kapalı derlemede CTA, /deneme ve yenileme; harici istekler engellendi |

Apache provası için PowerShell 7 ve belirtilen resmî imajı kullan. Test geçici konteyneri yalnız
loopback'e bağlar ve sentetik HTML ile geçici TLS sertifikası kullanır:

```powershell
docker pull docker.io/library/httpd@sha256:eef26a140e2817b6d9fa9b9eba883eb79b5a40032ca988503c8f7e40f90d0959
./deploy/Test-Vet8Apache.ps1 -Dist ./dist
```

Spring testi gerçek SecurityConfig ve Spring CorsFilter ile uygulama, PostgreSQL ve sağlayıcı
başlatmadan çalıştırıldı. Yerel sonuçlar Güzel Hosting’deki staging provasının yerine geçmez.

## 6. TRIAL metinleri ve ücretli satın alma

Yayımdan önce süre ve erişim bitişi, bir telefonla tek deneme, veri saklama/silme, sicil numarası,
onay zamanı ve IP, SMS/e-posta amacı ve aydınlatma/rıza ayrımı yetkili onayından geçer.
[VET-9](https://firattfurkann.atlassian.net/browse/VET-9) · [VET-13](https://firattfurkann.atlassian.net/browse/VET-13) · [VET-14](https://firattfurkann.atlassian.net/browse/VET-14)

Ücretli akışın canlı iyzico ve sunucu koruması, doğrulanmış alıcı/fatura bilgileri, yayımlanmış paket
fiyatları ve yasal metinleri ayrı aktivasyon kapsamındadır. Dönüş adresleri `/?kayit=basarili`,
`/?kayit=beklemede` ve `/?kayit=hata` mevcut davranışın parçasıdır.
