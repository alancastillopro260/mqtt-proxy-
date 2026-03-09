// server.js
const WebSocket = require('ws');
const tls       = require('tls');
const net       = require('net');

const PORT      = process.env.PORT || 8080;
const MQTT_HOST = 'd0181f7f.ala.us-east-1.emqxsl.com';
const MQTT_PORT = 8883;

const wss = new WebSocket.Server({ port: PORT });

console.log(`🚀 Proxy corriendo en puerto ${PORT}`);
console.log(`   Target → ${MQTT_HOST}:${MQTT_PORT}`);

// ── Test de conectividad al arrancar ──────────────────────────────
function testConnectivity() {
  console.log(`🔍 Probando conectividad hacia ${MQTT_HOST}:${MQTT_PORT}...`);
  const testSocket = tls.connect({
    host: MQTT_HOST,
    port: MQTT_PORT,
    rejectUnauthorized: false,
  });

  testSocket.on('secureConnect', () => {
    console.log(`✅ Conectividad TLS hacia EMQX OK`);
    testSocket.destroy();
  });

  testSocket.on('error', (err) => {
    console.error(`❌ ERROR de conectividad TLS: ${err.message}`);
    console.error(`   Code: ${err.code}`);
    // Si TLS falla, probar TCP plano
    console.log(`🔍 Probando TCP plano hacia ${MQTT_HOST}:${MQTT_PORT}...`);
    const tcpTest = net.connect(MQTT_PORT, MQTT_HOST);
    tcpTest.on('connect', () => {
      console.log(`✅ Conectividad TCP plano OK`);
      tcpTest.destroy();
    });
    tcpTest.on('error', (e) => {
      console.error(`❌ ERROR TCP plano: ${e.message}`);
      console.error(`   Railway puede estar bloqueando el puerto ${MQTT_PORT}`);
    });
  });
}

testConnectivity();

// ── Servidor WebSocket ────────────────────────────────────────────
wss.on('connection', (ws, req) => {
  const ip = req.socket.remoteAddress;
  console.log(`\n🔌 Nueva conexión WebSocket desde: ${ip}`);
  console.log(`   Subprotocolo solicitado: ${req.headers['sec-websocket-protocol'] || 'ninguno'}`);

  let tcpConnected = false;

  // Conectar al broker EMQX por TLS
  console.log(`   Conectando a EMQX TLS ${MQTT_HOST}:${MQTT_PORT}...`);
  const tcp = tls.connect({
    host:               MQTT_HOST,
    port:               MQTT_PORT,
    rejectUnauthorized: false,
  });

  tcp.on('secureConnect', () => {
    tcpConnected = true;
    console.log(`   ✅ TLS conectado a EMQX`);
  });

  tcp.on('data', (data) => {
    console.log(`   ← EMQX→WS: ${data.length} bytes`);
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(data);
    }
  });

  tcp.on('error', (err) => {
    console.error(`   ❌ Error TCP→EMQX: ${err.message} (code: ${err.code})`);
    if (ws.readyState === WebSocket.OPEN) ws.terminate();
  });

  tcp.on('close', () => {
    console.log(`   TCP cerrado (tcpConnected=${tcpConnected})`);
    if (ws.readyState === WebSocket.OPEN) ws.terminate();
  });

  ws.on('message', (data) => {
    console.log(`   → WS→EMQX: ${data.length} bytes`);
    if (tcp.writable) {
      tcp.write(data instanceof Buffer ? data : Buffer.from(data));
    }
  });

  ws.on('close', (code, reason) => {
    console.log(`   WebSocket cerrado. Code: ${code}, Reason: ${reason}`);
    tcp.destroy();
  });

  ws.on('error', (err) => {
    console.error(`   ❌ Error WebSocket: ${err.message}`);
    tcp.destroy();
  });
});

wss.on('error', (err) => {
  console.error(`❌ Error servidor WebSocket: ${err.message}`);
});
