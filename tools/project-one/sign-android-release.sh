#!/usr/bin/env bash
# Local, offline operator signing. No release publishing or network upload.
set -euo pipefail
umask 077
cd "$(dirname "$0")/../.."
if [[ $# -ne 4 ]]; then
  echo "Usage: bash tools/project-one/sign-android-release.sh UNSIGNED_DIR EXACT_COMMIT VERSION NEW_OUTPUT_DIR" >&2
  exit 2
fi
SRC=$(realpath "$1")
COMMIT="$2"
VERSION="$3"
OUT=$(realpath -m "$4")
KEYDIR="$HOME/.sysone-secrets/android-release"
KEY="$KEYDIR/sysone-store.p12"
PIN="$KEYDIR/certificate.sha256"
SDK="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-$HOME/Android/Sdk}}"
BT="$SDK/build-tools/35.0.0"
test -x "$BT/apksigner" || { echo "Install Android SDK build-tools 35.0.0 first."; exit 2; }
test -x "$BT/zipalign"
test -x "$BT/aapt"
command -v keytool >/dev/null
command -v openssl >/dev/null
node tools/project-one/verify-release-candidate.mjs android-unsigned "$SRC" "$COMMIT" "$VERSION"
test ! -e "$OUT"
mkdir -p "$KEYDIR"
[[ ! -L "$KEYDIR" && ! -L "$KEY" && ! -L "$PIN" ]]
chmod 700 "$KEYDIR"
if [[ ! -e "$KEY" ]]; then
  test ! -e "$PIN"
  echo "Creating permanent Android signing key. Keep a secure offline backup and remember its password."
  keytool -genkeypair -storetype PKCS12 -keystore "$KEY" -alias sysone-store -keyalg RSA -keysize 3072 -validity 10950 -dname "CN=SysOne Store, O=SysOne"
fi
chmod 600 "$KEY"
CERT=$(keytool -exportcert -keystore "$KEY" -alias sysone-store | openssl dgst -sha256 -r | awk '{print $1}')
[[ "$CERT" =~ ^[0-9a-f]{64}$ ]]
if [[ -e "$PIN" ]]; then
  [[ "$(cat "$PIN")" == "$CERT" ]] || { echo "Signing certificate changed; aborting."; exit 1; }
else
  (set -C; printf '%s\n' "$CERT" > "$PIN")
fi
mkdir "$OUT"
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT
cp "$SRC/app-release-unsigned.apk" "$TMP/input.apk"
node --input-type=module - "$SRC/release-evidence.json" "$TMP/input.apk" <<'JS'
import {readFileSync,createReadStream} from 'node:fs';import {createHash} from 'node:crypto';
const e=JSON.parse(readFileSync(process.argv[2],'utf8'));const h=createHash('sha256');let n=0;
for await(const b of createReadStream(process.argv[3])){h.update(b);n+=b.length}
if(h.digest('hex')!==e.sha256||n!==e.bytes)throw Error('Unsigned APK changed');
JS
"$BT/zipalign" -P 16 -f 4 "$TMP/input.apk" "$TMP/aligned.apk"
"$BT/apksigner" sign --ks "$KEY" --ks-key-alias sysone-store --min-sdk-version 28 --v2-signing-enabled true --v3-signing-enabled true --v4-signing-enabled false --out "$TMP/SysOneStore.apk" "$TMP/aligned.apk"
"$BT/zipalign" -c -P 16 4 "$TMP/SysOneStore.apk"
"$BT/apksigner" verify --verbose --print-certs --min-sdk-version 28 "$TMP/SysOneStore.apk" > "$TMP/verification.txt"
grep -Fx "Signer #1 certificate SHA-256 digest: $CERT" "$TMP/verification.txt"
grep -Fx "Number of signers: 1" "$TMP/verification.txt"
"$BT/aapt" dump badging "$TMP/SysOneStore.apk" > "$TMP/badging.txt"
node --input-type=module - "$SRC/release-evidence.json" "$TMP" "$CERT" "$OUT" <<'JS'
import {readFileSync,writeFileSync,createReadStream,copyFileSync,constants} from 'node:fs';import {createHash} from 'node:crypto';import {join} from 'node:path';
const [source,tmp,cert,out]=process.argv.slice(2),e=JSON.parse(readFileSync(source,'utf8'));
const badging=readFileSync(join(tmp,'badging.txt'),'utf8');
const pkg=badging.match(/^package: name='([^']+)' versionCode='([^']+)' versionName='([^']+)'/m);
if(!pkg||pkg[1]!=='top.sysone.store'||Number(pkg[2])!==e.versionCode||pkg[3]!==e.version||/^application-debuggable/m.test(badging)||!/^sdkVersion:'28'$/m.test(badging))throw Error('Unexpected APK identity or debug build');
const file=join(tmp,'SysOneStore.apk'),h=createHash('sha256');let bytes=0;for await(const b of createReadStream(file)){h.update(b);bytes+=b.length;}
const evidence={...e,channel:'signed-release-candidate',unsignedSha256:e.sha256,sha256:h.digest('hex'),bytes,certificateSha256:cert,applicationId:pkg[1]};
copyFileSync(file,join(out,'SysOneStore.apk'),constants.COPYFILE_EXCL);
writeFileSync(join(out,'release-evidence.json'),JSON.stringify(evidence,null,2)+'\n',{flag:'wx',mode:0o600});
console.log(JSON.stringify(evidence,null,2));
JS
echo "SIGNED ANDROID CANDIDATE: PASS — device acceptance still required"
