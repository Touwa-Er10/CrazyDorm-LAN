$ErrorActionPreference='Stop'
$root=$PSScriptRoot
$bt=Join-Path $env:ANDROID_HOME 'build-tools/35.0.0'
$jar=Join-Path $env:ANDROID_HOME 'platforms/android-35/android.jar'
$env:Path="$env:JAVA_HOME/bin;$bt;$env:Path"
$dst=Join-Path $root ('.build/'+[guid]::NewGuid().ToString('N'))
if(!$env:KS_PASS -or !$env:KS_FILE){throw 'Set KS_FILE and KS_PASS before building.'}
New-Item -ItemType Directory -Force "$dst/classes","$dst/dex","$dst/assets" | Out-Null
Push-Location $dst
try {
Copy-Item -LiteralPath "$root/android" -Destination . -Recurse
Copy-Item "$root/web" assets -Recurse -Force
function Invoke-BuildStep { $command,$arguments=$args; & $command @arguments; if($LASTEXITCODE -ne 0){throw $command} }

Invoke-BuildStep aapt2 compile --dir android/res -o res.zip
Invoke-BuildStep aapt2 link -I $jar --manifest android/AndroidManifest.xml -A assets -o base.apk res.zip
$files=(Get-ChildItem "$root/src/com/dorm/lightsout/core/*.java").FullName
& javac -encoding UTF-8 -source 8 -target 8 -classpath $jar -d classes android/MainActivity.java @files
if($LASTEXITCODE){throw 'javac'}
Invoke-BuildStep jar cf activity.jar -C classes .
Invoke-BuildStep java -cp "$bt/lib/d8.jar" com.android.tools.r8.D8 --min-api 24 --lib $jar --output dex activity.jar
Invoke-BuildStep jar uf base.apk -C dex classes.dex
Invoke-BuildStep zipalign -f 4 base.apk aligned.apk
Invoke-BuildStep java -jar "$bt/lib/apksigner.jar" sign --ks $env:KS_FILE --ks-pass env:KS_PASS --out lan.apk aligned.apk
Invoke-BuildStep java -jar "$bt/lib/apksigner.jar" verify --verbose lan.apk
Invoke-BuildStep zipalign -c 4 lan.apk
aapt dump badging lan.apk | Select-Object -First 7
Copy-Item lan.apk "$root/docs/LightsOut-LAN.apk"

} finally { Pop-Location }

