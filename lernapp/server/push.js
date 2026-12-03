// Web-Push-Benachrichtigungen an Handy, iPad und PC
import fs from "node:fs";
import path from "node:path";
import * as webpush from "web-push";
import { config } from "./config.js";
import { getDb, saveSoon, log } from "./store.js";

let publicKey = "";

export function initPush() {
  const keyFile = path.join(config.dataDir, "vapid.json");
  let keys;
  if (fs.existsSync(keyFile)) keys = JSON.parse(fs.readFileSync(keyFile, "utf8"));
  else {
    keys = webpush.generateVAPIDKeys();
    fs.writeFileSync(keyFile, JSON.stringify(keys));
  }
  webpush.setVapidDetails(config.vapidSubject, keys.publicKey, keys.privateKey);
  publicKey = keys.publicKey;
}

export const vapidPublicKey = () => publicKey;

export function addSubscription(sub, device) {
  const db = getDb();
  db.push = db.push.filter((p) => p.sub.endpoint !== sub.endpoint);
  db.push.push({ sub, device: device || "Gerät", added: new Date().toISOString() });
  saveSoon();
}

export async function notify(title, body, url = "/") {
  const db = getDb();
  if (!db.push.length) return;
  const payload = JSON.stringify({ title, body, url });
  const dead = [];
  await Promise.all(
    db.push.map(async (p) => {
      try {
        await webpush.sendNotification(p.sub, payload, { TTL: 6 * 3600 });
      } catch (err) {
        if (err.statusCode === 404 || err.statusCode === 410) dead.push(p.sub.endpoint);
        else log("push", `Fehler bei ${p.device}: ${err.message}`);
      }
    }),
  );
  if (dead.length) {
    db.push = db.push.filter((p) => !dead.includes(p.sub.endpoint));
    saveSoon();
  }
}
