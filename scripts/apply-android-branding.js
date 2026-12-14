const fs = require("node:fs");
const path = require("node:path");

const manifestPath = path.join("android", "app", "src", "main", "AndroidManifest.xml");
if (!fs.existsSync(manifestPath)) throw new Error("AndroidManifest.xml is missing; run Capacitor Android sync first.");

const drawableDir = path.join("android", "app", "src", "main", "res", "drawable");
fs.mkdirSync(drawableDir, { recursive: true });

// Updated launcher mark: purple/blue shopping bag, white K, and gold sweep.
const vector = `<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="108dp" android:height="108dp"
    android:viewportWidth="512" android:viewportHeight="512">
    <path android:fillColor="#FF4B18C8" android:pathData="M0,0h512v512h-512z"/>
    <path android:fillColor="#FF172BB8" android:strokeColor="#FFFFFFFF" android:strokeWidth="10" android:pathData="M104,184Q104,150 140,150h232Q408,150 408,184l-18,206h-268z"/>
    <path android:fillColor="#00000000" android:strokeColor="#FFFFFFFF" android:strokeWidth="22" android:strokeLineCap="round" android:pathData="M185,159v-32c0,-40 27,-61 71,-61s71,21 71,61v32"/>
    <path android:fillColor="#00000000" android:strokeColor="#FFFFFFFF" android:strokeWidth="34" android:strokeLineJoin="miter" android:pathData="M190,215v141M190,286l120,-79M190,286l122,81"/>
    <path android:fillColor="#FFFFC400" android:pathData="M76,330c59,88 189,25 189,25 98,-46 178,-120 178,-120 -30,115 -156,170 -156,170 -140,60 -211,-15 -211,-15z"/>
</vector>`;
fs.writeFileSync(path.join(drawableDir, "kulshi_icon.xml"), vector);

let xml = fs.readFileSync(manifestPath, "utf8");
if (/android:icon="[^"]+"/.test(xml)) xml = xml.replace(/android:icon="[^"]+"/, 'android:icon="@drawable/kulshi_icon"');
else xml = xml.replace("<application", '<application android:icon="@drawable/kulshi_icon"');
if (/android:label="[^"]+"/.test(xml)) xml = xml.replace(/android:label="[^"]+"/, 'android:label="كلشي يمك"');
else xml = xml.replace("<application", '<application android:label="كلشي يمك"');
fs.writeFileSync(manifestPath, xml);
if (!xml.includes('@drawable/kulshi_icon') || !xml.includes('كلشي يمك')) throw new Error("Kulshi launcher branding was not applied.");
console.log("Updated purple-blue K shopping-bag launcher icon and app label applied.");
