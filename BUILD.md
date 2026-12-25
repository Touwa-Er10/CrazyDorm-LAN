# 局域网版开发说明

房主打开安卓应用后，本机 Java 服务会在开房时监听 TCP 8123。房主通过回环地址连接，其他玩家从同一局域网访问。关闭房间会停止服务并断开客户端。

- `android/` 包含安卓入口、清单和图标。主界面调用本地开房接口，加入别人房间的页面不注入房主接口。
- `src/com/dorm/lightsout/core/` 包含房间、玩法和 WebSocket 服务。只有受罚玩家能提交选择，通电键保存在服务端。
- `client/` 是游戏前端源码，`web/` 是 APK 内置的资源。修改前端后在项目根目录执行 `npm ci` 和 `npm run build`。仓库已附构建后的 app.js。
- `docs/` 是静态展示页。用浏览器打开 index.html 即可预览。APK 链接指向同目录的 LightsOut-LAN.apk。

## 构建 APK

使用 Windows、PowerShell 7、JDK 17、Android SDK Platform 35 和 Build Tools 35.0.0。设置 JAVA_HOME 与 ANDROID_HOME 后运行以下命令。KS_FILE 指向项目外自己的单密钥签名库，库密码和密钥密码应相同。请保管好签名库，不要提交到仓库。

```powershell
$env:KS_FILE = (Resolve-Path 'D:/keys/lan.p12').Path
$env:KS_PASS = Read-Host '签名库密码' -MaskInput
try { ./build.ps1 } finally { Remove-Item Env:KS_PASS }
```

脚本在 .build 内创建独立目录并输出签名校验结果。换签名无法覆盖已有同包名应用。网页和安卓验证为不同环节，建议用两部手机实测开热点、二维码加入、切到后台后重连及关闭房间。

## 本地规则测试

将 org.json 的 json.jar 放在项目根目录。在 PowerShell 中执行以下命令。DevServer 的 testhost 仅供本地调试，避免在公共网络运行。

```powershell
New-Item -ItemType Directory -Force .build/test
$files = (Get-ChildItem src/com/dorm/lightsout/core/*.java,test/com/dorm/lightsout/core/*.java).FullName
javac -encoding UTF-8 -cp json.jar -d .build/test @files test/DevServer.java
java -cp ".build/test;json.jar" com.dorm.lightsout.core.LanTest
java -cp ".build/test;json.jar" DevServer 8123 web 100
```

在另一终端使用 Node 24 执行 `node test/fuzz.mjs 8123 1 DECK,DEVIL,CHAOS,DICE,DICE_WILD 2,4`。记分玩法的 money.mjs 使用多房间测试模式，启动 DevServer 时在末尾追加 hall 即可。
