// index.js
const admin = require("firebase-admin");

// ---- 1) Carga credenciales desde ENV (NO uses archivo local) ----
const sa = JSON.parse(process.env.SERVICE_ACCOUNT_JSON); // JSON tal cual
const databaseURL = process.env.DATABASE_URL;            // https://...default-rtdb.firebaseio.com
const topic = process.env.TOPIC || "tank_alerts";        // topic para FCM

admin.initializeApp({
  credential: admin.credential.cert(sa),
  databaseURL,
});

const db = admin.database();
const ref = db.ref("tank"); // <- cambia si usas otra ruta

console.log("✅ Notifier iniciado.");
console.log("📡 DB:", databaseURL);
console.log("🔔 Topic:", topic);

// Enviar notificación helper
async function pushNote(title, body, data = {}) {
  try {
    await admin.messaging().send({
      notification: { title, body },
      topic,
      data,
    });
    console.log("✅ FCM enviado:", title);
  } catch (e) {
    console.error("❌ FCM error:", e?.message || e);
  }
}

// Mantén el último estado para detectar cambios
let last = {
  valveOpen: null,
  waterLevel: null,
  flow: null,
};

// Lógica simple de disparadores (ajusta umbrales a tu gusto)
const LOW_LEVEL = 20;
const FULL_LEVEL = 95;

ref.on("value", (snap) => {
  const v = snap.val() || {};
  const status = v.status || {};
  const commands = v.commands || {};

  const lvl = Number(status.waterLevel ?? 0);
  const flow = Number(status.flow ?? 0); // si lo mandas
  const valve = !!commands.valveOpen;

  // 1) Cambió válvula
  if (last.valveOpen !== null && last.valveOpen !== valve) {
    pushNote(
      valve ? "Válvula abierta" : "Válvula cerrada",
      valve ? "Se abrió la electroválvula." : "Se cerró la electroválvula.",
      { type: "valveChange", valve: String(valve) }
    );
  }

  // 2) Umbral bajo
  if (lvl <= LOW_LEVEL && (last.waterLevel === null || last.waterLevel > LOW_LEVEL)) {
    pushNote("Nivel bajo", `La pila está en ${lvl}%`, { type: "lowLevel", level: String(lvl) });
  }

  // 3) Casi llena
  if (lvl >= FULL_LEVEL && (last.waterLevel === null || last.waterLevel < FULL_LEVEL)) {
    pushNote("Pila casi llena", `Nivel: ${lvl}%`, { type: "fullLevel", level: String(lvl) });
  }

  // 4) Flujo detectado (si reportas caudal > 0)
  if (flow > 0 && (last.flow === null || last.flow === 0)) {
    pushNote("Flujo detectado", `Caudal: ${flow} L/min`, { type: "flowDetected", flow: String(flow) });
  }

  last = { valveOpen: valve, waterLevel: lvl, flow };
}, (err) => {
  console.error("❌ Error DB:", err?.message || err);
});

// Evitar que el proceso termine (Render Worker ya lo mantiene, pero esto ayuda en pruebas locales)
setInterval(() => {}, 1 << 30);
