const fs = require("node:fs");
const path = require("node:path");

const manifestPath = path.join("android", "app", "src", "main", "AndroidManifest.xml");
if (!fs.existsSync(manifestPath)) {
  throw new Error("AndroidManifest.xml is missing; run Capacitor Android sync first.");
}

const drawableDir = path.join("android", "app", "src", "main", "res", "drawable");
fs.mkdirSync(drawableDir, { recursive: true });

// Canonical K lettermark matching assets/kulshi-icon.svg.
const vector = `<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="108dp" android:height="108dp"
    android:viewportWidth="512" android:viewportHeight="512">
    <path android:fillColor="#FF0B3B91" android:pathData="M112,0h288a112,112 0,0 1,112 112v288a112,112 0,0 1,-112 112h-288a112,112 0,0 1,-112 -112v-288a112,112 0,0 1,112 -112z"/>
    <path android:fillColor="#FF1768E8" android:pathData="M142,176h228l26,270H116z"/>
    <path android:fillColor="#00000000" android:strokeColor="#FF8CC8FF" android:strokeWidth="24" android:strokeLineCap="round" android:pathData="M190,184v-40c0,-52 27,-88 66,-88s66,36 66,88v40"/>
    <path android:fillColor="#00000000" android:strokeColor="#FFFFFFFF" android:strokeWidth="34" android:strokeLineCap="round" android:strokeLineJoin="round" android:pathData="M208,230v164 M208,312l112,-93 M208,312l117,94"/>
    <path android:fillColor="#00000000" android:strokeColor="#FFFFD84D" android:strokeWidth="19" android:strokeLineCap="round" android:pathData="M279,253l47,-40 M282,365l50,42"/>
    <path android:fillColor="#00000000" android:strokeColor="#FFF2AD12" android:strokeWidth="17" android:strokeLineCap="round" android:pathData="M104,430c91,53 220,53 304,-2"/>
</vector>
`;
fs.writeFileSync(path.join(drawableDir, "kulshi_icon.xml"), vector);

let xml = fs.readFileSync(manifestPath, "utf8");
if (!xml.includes('android:icon="@drawable/kulshi_icon"')) {
  if (/android:icon="[^"]+"/.test(xml)) xml = xml.replace(/android:icon="[^"]+"/, 'android:icon="@drawable/kulshi_icon"');
  else xml = xml.replace("<application", '<application android:icon="@drawable/kulshi_icon"');
}
if (/android:roundIcon="[^"]+"/.test(xml)) {
  xml = xml.replace(/android:roundIcon="[^"]+"/, 'android:roundIcon="@drawable/kulshi_icon"');
}
if (!xml.includes('android:label="كلشي يمك"')) {
  if (/android:label="[^"]+"/.test(xml)) xml = xml.replace(/android:label="[^"]+"/, 'android:label="كلشي يمك"');
  else xml = xml.replace("<application", '<application android:label="كلشي يمك"');
}
fs.writeFileSync(manifestPath, xml);
if (!xml.includes('@drawable/kulshi_icon') || !xml.includes('كلشي يمك')) {
  throw new Error("Canonical K / كلشي يمك Android branding was not applied.");
}
console.log("Canonical K launcher logo and كلشي يمك app label applied.");
