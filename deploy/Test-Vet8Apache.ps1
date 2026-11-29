param([Parameter(Mandatory)][string]$Dist)
$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true
$image = 'docker.io/library/httpd@sha256:eef26a140e2817b6d9fa9b9eba883eb79b5a40032ca988503c8f7e40f90d0959'
$temp = [IO.Path]::GetFullPath([IO.Path]::GetTempPath())
$fixture = Join-Path $temp ('vet8-apache-' + [Guid]::NewGuid().ToString('N'))
$web = Join-Path $fixture 'web'
$proof = Join-Path $fixture 'proof'
$container = $null
$checks = [Collections.Generic.List[string]]::new()

function Get-Inventory($directory) {
    Get-ChildItem -LiteralPath $directory -Force -Recurse -File | Sort-Object FullName | ForEach-Object {
        '{0}  {1}' -f (Get-FileHash -LiteralPath $_.FullName).Hash, [IO.Path]::GetRelativePath($directory, $_.FullName)
    }
}

function Start-Apache {
    $options = @('--rm','-d','--pull','never','--cap-drop','ALL','--cap-add','NET_BIND_SERVICE','--cap-add','SETUID','--cap-add','SETGID',
        '-p','127.0.0.1::80','-p','127.0.0.1::443','--mount',"type=bind,source=$web,target=/usr/local/apache2/htdocs,readonly",
        '--mount',"type=bind,source=$proof,target=/proof,readonly")
    $script:container = docker run @options $image httpd-foreground -c 'Include /proof/probe.conf'
    $script:httpPort = (docker port $container 80/tcp) -replace '^127\.0\.0\.1:', ''
    $script:httpsPort = (docker port $container 443/tcp) -replace '^127\.0\.0\.1:', ''
    for ($i = 0; $i -lt 25; $i++) {
        try {
            $null = curl.exe --noproxy '*' --silent --fail --max-time 2 "http://127.0.0.1:$httpPort/"
            return
        } catch { Start-Sleep -Milliseconds 200 }
    }
    docker logs $container
    throw 'Apache did not start'
}

function Expect($Name, $Uri, $Expected, $MatchingFile = '') {
    $argsForCurl = @('--noproxy','*','--silent','--show-error','--max-time','5','--cacert',(Join-Path $proof 'cert.pem'))
    foreach ($nameForDns in @('vetly.com.tr','www.vetly.com.tr')) {
        $argsForCurl += @('--connect-to',"${nameForDns}:80:127.0.0.1:$httpPort",'--connect-to',"${nameForDns}:443:127.0.0.1:$httpsPort")
    }
    $body = Join-Path $fixture 'response'
    $response = curl.exe @argsForCurl -o $body -w '%{http_code}|%{redirect_url}' -- $Uri
    if ($response -ne $Expected) { throw "$Name expected $Expected, got $response" }
    if ($MatchingFile -and (Get-FileHash -LiteralPath $body).Hash -ne (Get-FileHash -LiteralPath $MatchingFile).Hash) {
        throw "$Name response body mismatch"
    }
    $checks.Add("PASS $Name $Expected")
}

try {
    $null = New-Item -ItemType Directory -Path $web, $proof
    [IO.File]::WriteAllText((Join-Path $web 'index.html'), '<html><h1>VET-8 previous storefront fixture</h1></html>')
    foreach ($page in @('gizlilik-politikasi','kullanim-sartlari')) {
        [IO.File]::WriteAllText((Join-Path $web "$page.html"), "<html><h1>Prerender fixture $page</h1></html>")
    }
    'RewriteEngine On','RewriteRule "^(gizlilik-politikasi|kullanim-sartlari)/?$" "$1.html" [END]' |
        Set-Content -LiteralPath (Join-Path $web '.htaccess') -Encoding utf8NoBOM
    $null = New-Item -ItemType Directory -Path (Join-Path $web '.well-known/acme-challenge')
    Set-Content -LiteralPath (Join-Path $web '.well-known/acme-challenge/probe') -Value 'synthetic-certificate-validation'
    $baseline = @(Get-Inventory $web)
    $expectedLegal = @{}
    foreach ($legal in @('gizlilik-politikasi','kullanim-sartlari')) {
        $expectedLegal[$legal] = Join-Path $fixture "$legal.html"
        Copy-Item -LiteralPath (Join-Path $web "$legal.html") -Destination $expectedLegal[$legal]
    }
    $backup = Join-Path $fixture 'before.tar.gz'
    tar.exe -czf $backup -C $web .
    $backupHash = (Get-FileHash -LiteralPath $backup).Hash

    $rsa = [Security.Cryptography.RSA]::Create(2048)
    try {
        $request = [Security.Cryptography.X509Certificates.CertificateRequest]::new('CN=www.vetly.com.tr', $rsa,
            [Security.Cryptography.HashAlgorithmName]::SHA256, [Security.Cryptography.RSASignaturePadding]::Pkcs1)
        $san = [Security.Cryptography.X509Certificates.SubjectAlternativeNameBuilder]::new()
        $san.AddDnsName('www.vetly.com.tr')
        $san.AddDnsName('vetly.com.tr')
        $request.CertificateExtensions.Add($san.Build())
        $cert = $request.CreateSelfSigned([DateTimeOffset]::UtcNow.AddMinutes(-1), [DateTimeOffset]::UtcNow.AddHours(1))
        [IO.File]::WriteAllText((Join-Path $proof 'cert.pem'), $cert.ExportCertificatePem())
        [IO.File]::WriteAllText((Join-Path $proof 'key.pem'), $rsa.ExportPkcs8PrivateKeyPem())
        $cert.Dispose()
    } finally { $rsa.Dispose() }

    @(
        'ServerName www.vetly.com.tr',
        'LoadModule rewrite_module modules/mod_rewrite.so',
        'LoadModule ssl_module modules/mod_ssl.so',
        'Listen 443',
        '<Directory "/usr/local/apache2/htdocs">',
        '    Options -Indexes -MultiViews',
        '    AllowOverride FileInfo',
        '    Require all granted',
        '</Directory>',
        '<VirtualHost *:443>',
        '    ServerName www.vetly.com.tr',
        '    ServerAlias vetly.com.tr',
        '    SSLEngine On',
        '    SSLCertificateFile /proof/cert.pem',
        '    SSLCertificateKeyFile /proof/key.pem',
        '</VirtualHost>'
    ) | Set-Content -LiteralPath (Join-Path $proof 'probe.conf') -Encoding utf8NoBOM

    Start-Apache
    Expect 'baseline apex' 'http://vetly.com.tr/' '200|' (Join-Path $web 'index.html')
    Expect 'baseline trial inaccessible' 'https://www.vetly.com.tr/deneme' '404|'
    Get-ChildItem -LiteralPath $Dist -Force | Copy-Item -Destination $web -Recurse -Force
    Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'htaccess.example') -Destination (Join-Path $web '.htaccess') -Force

    Expect 'HTTP apex and query' 'http://vetly.com.tr/?a=1&b=2' '301|https://www.vetly.com.tr/?a=1&b=2'
    Expect 'HTTP www' 'http://www.vetly.com.tr/deneme' '301|https://www.vetly.com.tr/deneme'
    Expect 'HTTPS apex' 'https://vetly.com.tr/gizlilik-politikasi' '301|https://www.vetly.com.tr/gizlilik-politikasi'
    Expect 'canonical no second redirect' 'https://www.vetly.com.tr/' '200|' (Join-Path $Dist 'index.html')
    Expect 'trial direct' 'https://www.vetly.com.tr/deneme' '200|' (Join-Path $Dist 'index.html')
    Expect 'trial refreshed' 'https://www.vetly.com.tr/deneme' '200|' (Join-Path $Dist 'index.html')
    Expect 'trial trailing slash' 'https://www.vetly.com.tr/deneme/' '200|' (Join-Path $Dist 'index.html')
    foreach ($legal in @('gizlilik-politikasi','kullanim-sartlari')) {
        Expect "prerendered $legal" "https://www.vetly.com.tr/$legal" '200|' $expectedLegal[$legal]
    }
    $asset = Get-ChildItem -LiteralPath (Join-Path $Dist 'assets') -Filter '*.js' | Select-Object -First 1
    Expect 'hashed JavaScript' "https://www.vetly.com.tr/assets/$($asset.Name)" '200|' $asset.FullName
    Expect 'sitemap' 'https://www.vetly.com.tr/sitemap.xml' '200|' (Join-Path $Dist 'sitemap.xml')
    Expect 'missing route' 'https://www.vetly.com.tr/nonexistent-vet8' '404|'
    Expect 'missing asset' 'https://www.vetly.com.tr/assets/absent-vet8.js' '404|'
    Expect 'ACME exception' 'http://vetly.com.tr/.well-known/acme-challenge/probe' '200|'
    docker stop $container | Out-Null
    $container = $null

    if ((Get-FileHash -LiteralPath $backup).Hash -ne $backupHash) { throw 'Backup SHA-256 changed' }
    Move-Item -LiteralPath $web -Destination (Join-Path $fixture 'candidate')
    $null = New-Item -ItemType Directory -Path $web
    tar.exe -xzf $backup -C $web
    if (@(Compare-Object -ReferenceObject $baseline -DifferenceObject @(Get-Inventory $web)).Count) { throw 'Rollback inventory mismatch' }
    $checks.Add('PASS restored file SHA-256 inventory including .htaccess')
    Start-Apache
    Expect 'rollback homepage' 'http://vetly.com.tr/' '200|' (Join-Path $web 'index.html')
    Expect 'rollback trial inaccessible' 'https://www.vetly.com.tr/deneme' '404|'
    @($checks; "APACHE_PASS=$($checks.Count)")
} finally {
    if ($container) { docker rm -f $container | Out-Null }
    if ($fixture.StartsWith($temp, [StringComparison]::OrdinalIgnoreCase) -and
        ([IO.Path]::GetFileName($fixture) -match '^vet8-apache-[a-f0-9]{32}$') -and [IO.Directory]::Exists($fixture)) {
        [IO.Directory]::Delete($fixture, $true)
    }
}
