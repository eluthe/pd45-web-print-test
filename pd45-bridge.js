#!/usr/bin/env node
/**
 * MilkFlow / Honeywell PD45 Local HTTP -> Raw TCP Print Bridge
 *
 * Bridges HTTPS web pages (e.g. https://eluthe.github.io/pd45-web-print-test/)
 * to a raw TCP / Ethernet-to-RS232 serial device server (default 172.20.5.74:5130).
 *
 * Zero dependencies — uses Node.js built-in `http` and `net` modules.
 * Usage:
 *   node pd45-bridge.js
 *   PRINTER_HOST=172.20.5.74 PRINTER_PORT=5130 BRIDGE_PORT=8787 node pd45-bridge.js
 */

const http = require('http');
const net = require('net');

const BRIDGE_HOST = '127.0.0.1';
const BRIDGE_PORT = Number(process.env.BRIDGE_PORT) || 8787;
const DEFAULT_PRINTER_HOST = process.env.PRINTER_HOST || '172.20.5.74';
const DEFAULT_PRINTER_PORT = Number(process.env.PRINTER_PORT) || 5130;

function setCorsHeaders(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader(
    'Access-Control-Allow-Headers',
    'Content-Type, X-Printer-Host, X-Printer-Port, X-Expect-Reply'
  );
  res.setHeader('Access-Control-Allow-Private-Network', 'true');
}

function sendToRawTcp({ host, port, payload, expectReply }) {
  return new Promise((resolve, reject) => {
    const start = Date.now();
    const socket = new net.Socket();
    const replyChunks = [];
    let settled = false;
    let replyTimer = null;

    const finish = (err) => {
      if (settled) return;
      settled = true;
      if (replyTimer) clearTimeout(replyTimer);
      try {
        socket.destroy();
      } catch (_) {}
      if (err) {
        reject(err);
      } else {
        const replyBuf = Buffer.concat(replyChunks);
        resolve({
          ok: true,
          target: `${host}:${port}`,
          bytesSent: payload.length,
          replyBytes: replyBuf.length,
          reply: replyBuf.toString('utf8'),
          elapsedMs: Date.now() - start,
        });
      }
    };

    socket.setTimeout(5000);

    socket.on('error', (err) => finish(err));
    socket.on('timeout', () => {
      if (replyChunks.length > 0 || expectReply) {
        finish(null);
      } else {
        finish(new Error(`TCP connection to ${host}:${port} timed out after 5000 ms`));
      }
    });

    socket.on('data', (chunk) => {
      replyChunks.push(chunk);
      if (replyTimer) clearTimeout(replyTimer);
      // Give the RS-232 adapter 250 ms after the last received chunk to finish replying
      replyTimer = setTimeout(() => finish(null), 250);
    });

    socket.on('end', () => finish(null));

    socket.connect(port, host, () => {
      socket.write(payload, () => {
        // Wait for RS-232 status reply if requested, otherwise flush and close shortly after write
        const waitMs = expectReply ? 1500 : 250;
        replyTimer = setTimeout(() => {
          try {
            socket.end();
          } catch (_) {}
          finish(null);
        }, waitMs);
      });
    });
  });
}

const server = http.createServer((req, res) => {
  setCorsHeaders(res);

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  if (req.method === 'GET' && req.url === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(
      JSON.stringify({
        ok: true,
        bridge: `http://${BRIDGE_HOST}:${BRIDGE_PORT}/print`,
        defaultTarget: `${DEFAULT_PRINTER_HOST}:${DEFAULT_PRINTER_PORT}`,
      })
    );
    return;
  }

  if (req.method !== 'POST') {
    res.writeHead(405, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: false, error: 'Use POST /print with raw printer payload' }));
    return;
  }

  const host = String(req.headers['x-printer-host'] || DEFAULT_PRINTER_HOST).trim();
  const port = Number(req.headers['x-printer-port']) || DEFAULT_PRINTER_PORT;
  const expectReply = String(req.headers['x-expect-reply'] || '') === '1';

  const chunks = [];
  req.on('data', (chunk) => chunks.push(chunk));
  req.on('end', async () => {
    const payload = Buffer.concat(chunks);
    console.log(
      `[${new Date().toISOString()}] POST ${req.url} -> tcp://${host}:${port} (${payload.length} bytes${expectReply ? ', expect reply' : ''})`
    );
    try {
      const result = await sendToRawTcp({ host, port, payload, expectReply });
      console.log(
        `  OK: sent ${result.bytesSent} B in ${result.elapsedMs} ms${result.replyBytes ? ` (RX ${result.replyBytes} B)` : ''}`
      );
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(result));
    } catch (err) {
      console.error(`  ERR: ${err.message}`);
      res.writeHead(502, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          ok: false,
          target: `${host}:${port}`,
          error: err.message,
        })
      );
    }
  });
});

server.listen(BRIDGE_PORT, BRIDGE_HOST, () => {
  console.log('');
  console.log('Honeywell PD45 Local HTTP -> Raw TCP Print Bridge');
  console.log(`  Listening:      http://${BRIDGE_HOST}:${BRIDGE_PORT}/print`);
  console.log(`  Default target: tcp://${DEFAULT_PRINTER_HOST}:${DEFAULT_PRINTER_PORT}`);
  console.log('  Open https://eluthe.github.io/pd45-web-print-test/ and click "POST Raw"');
  console.log('');
});
