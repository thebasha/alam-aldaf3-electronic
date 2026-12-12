const fs = require("node:fs");
const path = require("node:path");

const manifestPath = path.join("android", "app", "src", "main", "AndroidManifest.xml");
if (!fs.existsSync(manifestPath)) {
  throw new Error("AndroidManifest.xml is missing; run Capacitor Android sync first.");
}

const drawableDir = path.join("android", "app", "src", "main", "res", "drawable");
fs.mkdirSync(drawableDir, { recursive: true });

// Canonical launcher mark matching assets/kulshi-icon.svg: blue shopping bag + gold check.
const vector = `<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="108dp" android:height="108dp"
    android:viewportWidth="512" android:viewportHeight="512">
    <path android:fillColor="#FFF7FBFF" android:pathData="M112,0h288a112,112 0,0 1,112 112v288a112,112 0,0 1,-112 112h-288a112,112 0,0 1,-112 -112v-288a112,112 0,0 1,112 -112z"/>
    <path android:fillColor="#FF168BFF" android:pathData="M145,190h222l26,235H119z"/>
    <path android:fillColor="#FF0750BD" android:pathData="M190,198v-45c0,-48 29,-82 66,-82s66,34 66,82v45h-22v-45c0,-34 -18,-59 -44,-59s-44,25 -44,59v45z"/>
    <path android:fillColor="#00000000" android:strokeColor="#FF082E70" android:strokeWidth="13" android:strokeLineJoin="round" android:pathData="M145,190h222l26,235H119z"/>
    <path android:fillColor="#00000000" android:strokeColor="#FFFFD84D" android:strokeWidth="31" android:strokeLineCap="round" android:strokeLineJoin="round" android:pathData="M165,305l55,55 129,-137"/>
</vector>
`;
fs.writeFileSync(path.join(drawableDir, "kulshi_icon.xml"), vector);

let xml = fs.readFileSync(manifestPath, "utf8");
if (!xml.includes('android:icon="@drawable/kulshi_icon"')) {
  if (/android:icon="[^"]+"/.test(xml)) xml = xml.replace(/android:icon="[^"]+"/, 'android:icon="@drawable/kulshi_icon"');
  else xml = xml.replace("<application", '<application android:icon="@drawable/kulshi_icon"');
}
if (!xml.includes('android:label="كلشي | KULSHI"')) {
  if (/android:label="[^"]+"/.test(xml)) xml = xml.replace(/android:label="[^"]+"/, 'android:label="كلشي | KULSHI"');
  else xml = xml.replace("<application", '<application android:label="كلشي | KULSHI"');
}
fs.writeFileSync(manifestPath, xml);
if (!xml.includes('@drawable/kulshi_icon') || !xml.includes('كلشي | KULSHI')) {
  throw new Error("Canonical Kulshi Android branding was not applied.");
}
console.log("Canonical Kulshi shopping-bag logo and app label applied.");
