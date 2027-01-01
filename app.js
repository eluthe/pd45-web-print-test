/* ==========================================================================
   Honeywell PD45 Web Printing Test Suite
   Zero-dependency vanilla JS:
   - ISO/IEC 15417 Code 128B encoder + scannable SVG renderer
   - ZSim2 (ZPL-II), Direct Protocol (DP), IPL, DPL command builders (203/300 dpi)
   - OS Driver Print (window.print + dynamic @page), WebUSB, Web Serial, HTTP Bridge
   - Test Scorecard & Markdown Report Export
   ========================================================================== */

(function (root) {
  'use strict';

  /* ------------------------------------------------------------------------
     1. ISO/IEC 15417 Code 128B Encoder & SVG Renderer
     ------------------------------------------------------------------------ */
  const CODE128_PATTERNS = [
    '212222', '222122', '222221', '121223', '121322', '131222', '122213', '122312', '132212', '221213',
    '221312', '231212', '112232', '122132', '122231', '113222', '123122', '123221', '223211', '221132',
    '221231', '213212', '223112', '312131', '311222', '321122', '321221', '312212', '322112', '322211',
    '212123', '212321', '232121', '111323', '131123', '131321', '112313', '132113', '132311', '211313',
    '231113', '231311', '112133', '112331', '132131', '113123', '113321', '133121', '313121', '211331',
    '231131', '213113', '213311', '213131', '311123', '311321', '331121', '312113', '312311', '332111',
    '314111', '221411', '431111', '111224', '111422', '121124', '121421', '141122', '141221', '112214',
    '112412', '122114', '122411', '142112', '142211', '241211', '221114', '413111', '241112', '134111',
    '111242', '121142', '121241', '114212', '124112', '124211', '411212', '421112', '421211', '212141',
    '214121', '412121', '111143', '111341', '131141', '114113', '114311', '411113', '411311', '113141',
    '114131', '311141', '411131', '211412', '211214', '211232', '2331112'
  ];

  const CODE128_START_B = 104;
  const CODE128_STOP = 106;

  function sanitizeCode128B(text) {
    const raw = String(text || '').trim();
    let cleaned = '';
    for (let i = 0; i < raw.length; i++) {
      const code = raw.charCodeAt(i);
      if (code >= 32 && code <= 126) {
        cleaned += raw[i];
      }
    }
    return cleaned || 'PD45-TEST';
  }

  function encodeCode128B(inputText) {
    const text = sanitizeCode128B(inputText);
    const values = [CODE128_START_B];
    let checksumSum = CODE128_START_B;

    for (let i = 0; i < text.length; i++) {
      const val = text.charCodeAt(i) - 32;
      values.push(val);
      checksumSum += val * (i + 1);
    }

    const checksum = checksumSum % 103;
    values.push(checksum);
    values.push(CODE128_STOP);

    const patterns = values.map((v) => CODE128_PATTERNS[v]);
    const widths = [];
    let totalModules = 0;

    for (let p = 0; p < patterns.length; p++) {
      const pat = patterns[p];
      for (let j = 0; j < pat.length; j++) {
        const w = Number(pat[j]);
        widths.push(w);
        totalModules += w;
      }
    }

    return {
      text,
      values,
      checksum,
      patterns,
      widths,
      totalModules,
      quietZoneModules: 10
    };
  }

  function renderCode128BSvg(inputText, options) {
    const opts = options || {};
    const height = opts.height || 52;
    const quietZone = opts.quietZone != null ? opts.quietZone : 10;
    const encoded = encodeCode128B(inputText);
    const totalWidth = encoded.totalModules + quietZone * 2;

    let x = quietZone;
    const rects = [];
    for (let i = 0; i < encoded.widths.length; i++) {
      const w = encoded.widths[i];
      if (i % 2 === 0) {
        rects.push(`<rect x="${x}" y="0" width="${w}" height="${height}" fill="#000000"/>`);
      }
      x += w;
    }

    return {
      encoded,
      svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${totalWidth} ${height}" preserveAspectRatio="xMidYMid meet" shape-rendering="crispEdges" role="img" aria-label="Code 128B barcode ${escapeXml(encoded.text)}"><rect x="0" y="0" width="${totalWidth}" height="${height}" fill="#FFFFFF"/>${rects.join('')}</svg>`
    };
  }

  function escapeXml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  /* ------------------------------------------------------------------------
     2. Presets, Geometry & Command Language Utilities
     ------------------------------------------------------------------------ */
  function formatNowTimestamp(dateObj) {
    const d = dateObj || new Date();
    const pad = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }

  const PRESETS = {
    milk_sample: {
      id: 'milk_sample',
      name: 'Milk Sample Label',
      widthMm: 100,
      heightMm: 50,
      barcode: 'SMP-0042',
      title: 'MILK SAMPLE',
      ticket: 'MLK-0008',
      tanker: 'WX21 MLK',
      milkType: 'FA',
      route: 'R14',
      haulier: 'MilkFlow QA Lab',
      extra: 'Sample Tube · Lab Intake',
      timestamp: ''
    },
    tanker_intake: {
      id: 'tanker_intake',
      name: 'Tanker Intake Ticket',
      widthMm: 100,
      heightMm: 75,
      barcode: 'MLK-0008',
      title: 'TANKER INTAKE TICKET',
      ticket: 'MLK-0008',
      tanker: 'WX21 MLK',
      milkType: 'FA',
      route: 'R14',
      haulier: 'Valley Bulk Transport',
      extra: 'Gross 28,440kg | Tare 13,120kg | Net 15,320kg | 1st 04:35',
      timestamp: ''
    },
    calibration: {
      id: 'calibration',
      name: 'Printhead & Margin Calibration',
      widthMm: 100,
      heightMm: 50,
      barcode: 'PD45-CAL-203',
      title: 'PD45 CALIBRATION',
      ticket: 'CAL-TEST',
      tanker: '203 DPI',
      milkType: 'BORDER',
      route: '10MM',
      haulier: 'Honeywell PD45 Head Check',
      extra: '10mm Ticks · Darkness Bar · Code 128B Scan Check',
      timestamp: ''
    },
    small_vial: {
      id: 'small_vial',
      name: 'Small Sample Vial',
      widthMm: 50,
      heightMm: 25,
      barcode: 'SMP-0042',
      title: 'SAMPLE VIAL',
      ticket: 'MLK-0008',
      tanker: 'WX21 MLK',
      milkType: 'FA',
      route: 'R14',
      haulier: 'MilkFlow',
      extra: 'Vial QA',
      timestamp: ''
    }
  };

  const LANG_META = {
    zpl: {
      id: 'zpl',
      name: 'ZSim2 (ZPL-II)',
      ext: 'zpl',
      statusDisplay: '~HS',
      statusWire: '~HS\r\n'
    },
    dp: {
      id: 'dp',
      name: 'Direct Protocol (DP)',
      ext: 'dp',
      statusDisplay: 'PRINT VERSION$',
      statusWire: 'PRINT VERSION$\r\n'
    },
    ipl: {
      id: 'ipl',
      name: 'IPL (Intermec)',
      ext: 'ipl',
      statusDisplay: '<STX><ESC>S<ETX>',
      statusWire: '\x02\x1BS\x03'
    },
    dpl: {
      id: 'dpl',
      name: 'DPL (Datamax)',
      ext: 'dpl',
      statusDisplay: '<STX>a',
      statusWire: '\x02a\r\n'
    }
  };

  function getDotsPerMm(dpi) {
    return Number(dpi) === 300 ? 12 : 8;
  }

  function sanitizeCmdText(str, maxLen) {
    const clean = String(str || '')
      .replace(/[\r\n\t\x00-\x1F\x7F]/g, ' ')
      .replace(/[\^~"]/g, ' ')
      .trim();
    return maxLen ? clean.slice(0, maxLen) : clean;
  }

  /* Convert human-readable control tags (<STX>, <ETX>, <ESC>, <ETB>, <CAN>, <RS>)
     into genuine control-byte strings for wire transmission / file export. */
  function tokensToWireString(text) {
    return String(text || '')
      .replace(/<STX>/g, '\x02')
      .replace(/<ETX>/g, '\x03')
      .replace(/<ESC>/g, '\x1B')
      .replace(/<ETB>/g, '\x17')
      .replace(/<CAN>/g, '\x18')
      .replace(/<RS>/g, '\x1E')
      .replace(/<CR>/g, '\r')
      .replace(/<LF>/g, '\n');
  }

  function wireStringToDisplay(raw) {
    return String(raw || '')
      .replace(/\x02/g, '<STX>')
      .replace(/\x03/g, '<ETX>')
      .replace(/\x1B/g, '<ESC>')
      .replace(/\x17/g, '<ETB>')
      .replace(/\x18/g, '<CAN>')
      .replace(/\x1E/g, '<RS>');
  }

  function stringToBytes(str) {
    const bytes = new Uint8Array(str.length);
    for (let i = 0; i < str.length; i++) {
      bytes[i] = str.charCodeAt(i) & 0xff;
    }
    return bytes;
  }

  function getPayloadWireBytes(text, lang) {
    const wireStr = (lang === 'ipl' || lang === 'dpl') ? tokensToWireString(text) : String(text || '');
    return {
      wireStr,
      bytes: stringToBytes(wireStr)
    };
  }

  /* ------------------------------------------------------------------------
     3. Raw Command Generators (ZSim2/ZPL-II, Direct Protocol, IPL, DPL)
     ------------------------------------------------------------------------ */
  function buildZplCommand(cfg) {
    const dpm = getDotsPerMm(cfg.dpi);
    const mm = (v) => Math.round(v * dpm);
    const widthDots = mm(cfg.widthMm);
    const heightDots = mm(cfg.heightMm);
    const darkness = String(Math.max(0, Math.min(30, Number(cfg.darkness) || 15))).padStart(2, '0');
    const speed = Math.max(2, Math.min(10, Number(cfg.speed) || 4));
    const copies = Math.max(1, Math.min(20, Number(cfg.copies) || 1));
    const barcode = sanitizeCode128B(cfg.barcode);
    const title = sanitizeCmdText(cfg.title, 34);
    const ticket = sanitizeCmdText(cfg.ticket, 20);
    const tanker = sanitizeCmdText(cfg.tanker, 20);
    const milkType = sanitizeCmdText(cfg.milkType, 12);
    const route = sanitizeCmdText(cfg.route, 12);
    const haulier = sanitizeCmdText(cfg.haulier, 36);
    const timestamp = sanitizeCmdText(cfg.timestamp || formatNowTimestamp(), 24);
    const extra = sanitizeCmdText(cfg.extra, 60);
    const isSmall = cfg.widthMm <= 60 || cfg.heightMm <= 30;
    const modWidth = isSmall ? (cfg.dpi === 300 ? 2 : 1) : (cfg.dpi === 300 ? 3 : 2);

    const lines = [
      '^XA',
      '^CI28',
      `^PW${widthDots}`,
      `^LL${heightDots}`,
      '^LH0,0',
      `^PR${speed}`,
      `~SD${darkness}`
    ];

    if (cfg.preset === 'calibration') {
      const inset = mm(1.5);
      const boxW = Math.max(20, widthDots - inset * 2);
      const boxH = Math.max(20, heightDots - inset * 2);
      const borderT = Math.max(2, Math.round(dpm * 0.35));

      // Outer border frame
      lines.push(`^FO${inset},${inset}^GB${boxW},${boxH},${borderT}^FS`);

      // Top 10mm ruler ticks
      for (let xMm = 10; xMm < cfg.widthMm; xMm += 10) {
        const tx = mm(xMm);
        lines.push(`^FO${tx},${inset}^GB${Math.max(2, Math.round(dpm * 0.25))},${mm(3)},${Math.max(2, Math.round(dpm * 0.25))}^FS`);
        lines.push(`^FO${tx + mm(0.8)},${mm(4.5)}^A0N,${mm(2.2)},${mm(2.2)}^FD${xMm}^FS`);
      }

      // Left 10mm ruler ticks
      for (let yMm = 10; yMm < cfg.heightMm; yMm += 10) {
        const ty = mm(yMm);
        lines.push(`^FO${inset},${ty}^GB${mm(3)},${Math.max(2, Math.round(dpm * 0.25))},${Math.max(2, Math.round(dpm * 0.25))}^FS`);
      }

      // Title + hardware spec
      lines.push(`^FO${mm(6)},${mm(8)}^A0N,${mm(4)},${mm(4)}^FDPD45 CALIBRATION ${cfg.widthMm}x${cfg.heightMm}mm @ ${cfg.dpi}DPI^FS`);
      lines.push(`^FO${mm(6)},${mm(13)}^A0N,${mm(2.6)},${mm(2.6)}^FDDOTS: ${widthDots}x${heightDots}  DARK:${darkness}  SPD:${speed}IPS  ${timestamp}^FS`);

      // Dot / Darkness test block + vertical ladder
      const barY = mm(17.5);
      const barH = mm(6);
      lines.push(`^FO${mm(6)},${barY}^GB${mm(24)},${barH},${barH}^FS`);
      for (let i = 0; i < 14; i++) {
        const bx = mm(33 + i * 2);
        lines.push(`^FO${bx},${barY}^GB${mm(1)},${barH},${mm(1)}^FS`);
      }
      lines.push(`^FO${mm(63)},${barY + mm(1.5)}^A0N,${mm(2.6)},${mm(2.6)}^FDHEAD/DARKNESS BAR^FS`);

      // Calibration Code 128B scan check
      const bcH = mm(Math.max(10, Math.min(14, cfg.heightMm * 0.28)));
      lines.push(`^FO${mm(8)},${mm(Math.max(26, cfg.heightMm - 22))}^BY${modWidth},3,${bcH}^BCN,${bcH},Y,N,N^FD${barcode}^FS`);
    } else if (isSmall) {
      // Compact 50x25mm layout
      lines.push(`^FO${mm(2)},${mm(1.8)}^A0N,${mm(3.2)},${mm(3.2)}^FD${barcode}^FS`);
      lines.push(`^FO${mm(26)},${mm(2)}^A0N,${mm(2.4)},${mm(2.4)}^FD${milkType} | ${route}^FS`);
      lines.push(`^FO${mm(2)},${mm(5.6)}^A0N,${mm(2.2)},${mm(2.2)}^FD${ticket} ${tanker}^FS`);
      lines.push(`^FO${mm(2)},${mm(8.6)}^GB${mm(cfg.widthMm - 4)},${Math.max(1, Math.round(dpm * 0.2))},${Math.max(1, Math.round(dpm * 0.2))}^FS`);
      const bcH = mm(Math.max(8, cfg.heightMm - 15));
      lines.push(`^FO${mm(3)},${mm(10)}^BY${modWidth},3,${bcH}^BCN,${bcH},Y,N,N^FD${barcode}^FS`);
    } else {
      // Standard 100x50mm / 100x75mm / 100x150mm layout
      const padX = mm(4);
      const innerW = Math.max(40, widthDots - padX * 2);
      const lineT = Math.max(2, Math.round(dpm * 0.3));

      lines.push(`^FO${padX},${mm(3)}^A0N,${mm(4.5)},${mm(4.5)}^FD${title}^FS`);
      lines.push(`^FO${mm(cfg.widthMm - 28)},${mm(3.2)}^A0N,${mm(4)},${mm(4)}^FD${ticket}^FS`);
      lines.push(`^FO${padX},${mm(8.8)}^GB${innerW},${lineT},${lineT}^FS`);

      lines.push(`^FO${padX},${mm(10.5)}^A0N,${mm(2.8)},${mm(2.8)}^FDTANKER: ${tanker}^FS`);
      lines.push(`^FO${mm(46)},${mm(10.5)}^A0N,${mm(2.8)},${mm(2.8)}^FDTYPE: ${milkType}^FS`);
      lines.push(`^FO${mm(72)},${mm(10.5)}^A0N,${mm(2.8)},${mm(2.8)}^FDROUTE: ${route}^FS`);

      lines.push(`^FO${padX},${mm(14.8)}^A0N,${mm(2.6)},${mm(2.6)}^FD${haulier}^FS`);
      lines.push(`^FO${mm(62)},${mm(14.8)}^A0N,${mm(2.6)},${mm(2.6)}^FD${timestamp}^FS`);

      if (cfg.heightMm >= 65 || extra) {
        lines.push(`^FO${padX},${mm(19.2)}^A0N,${mm(2.6)},${mm(2.6)}^FD${extra}^FS`);
      }

      const bcTopMm = cfg.heightMm >= 65 ? 27 : 24;
      const bcHeightMm = Math.max(12, Math.min(24, cfg.heightMm - bcTopMm - 9));
      lines.push(`^FO${mm(8)},${mm(bcTopMm)}^BY${modWidth},3,${mm(bcHeightMm)}^BCN,${mm(bcHeightMm)},Y,N,N^FD${barcode}^FS`);
    }

    lines.push(`^PQ${copies},0,1,Y`);
    lines.push('^XZ');

    const raw = lines.join('\r\n') + '\r\n';
    return { raw, display: raw };
  }

  function buildDpCommand(cfg) {
    const dpm = getDotsPerMm(cfg.dpi);
    const mm = (v) => Math.round(v * dpm);
    const widthDots = mm(cfg.widthMm);
    const heightDots = mm(cfg.heightMm);
    const copies = Math.max(1, Math.min(20, Number(cfg.copies) || 1));
    const barcode = sanitizeCode128B(cfg.barcode);
    const title = sanitizeCmdText(cfg.title, 34);
    const ticket = sanitizeCmdText(cfg.ticket, 20);
    const tanker = sanitizeCmdText(cfg.tanker, 20);
    const milkType = sanitizeCmdText(cfg.milkType, 12);
    const route = sanitizeCmdText(cfg.route, 12);
    const haulier = sanitizeCmdText(cfg.haulier, 36);
    const timestamp = sanitizeCmdText(cfg.timestamp || formatNowTimestamp(), 24);
    const extra = sanitizeCmdText(cfg.extra, 60);
    const isSmall = cfg.widthMm <= 60 || cfg.heightMm <= 30;
    const barMag = isSmall ? (cfg.dpi === 300 ? 2 : 1) : (cfg.dpi === 300 ? 3 : 2);

    // Honeywell Direct Protocol origin (0,0) is bottom-left.
    // With ALIGN 7 (top-left of field), top-down mm maps cleanly via heightDots - mm(topMm).
    const dpY = (topMm) => Math.max(0, heightDots - mm(topMm));

    const lines = [
      'NASC 8',
      'CLL',
      `REM PD45 Direct Protocol ${cfg.widthMm}x${cfg.heightMm}mm @ ${cfg.dpi}dpi (${widthDots}x${heightDots} dots)`,
      'DIR 1',
      'ALIGN 7'
    ];

    if (cfg.preset === 'calibration') {
      const inset = mm(1.5);
      const boxW = Math.max(20, widthDots - inset * 2);
      const boxH = Math.max(20, heightDots - inset * 2);
      const borderT = Math.max(2, Math.round(dpm * 0.35));

      lines.push('ALIGN 1');
      lines.push(`PP ${inset},${inset}:PRBOX ${boxW},${boxH},${borderT}`);
      for (let xMm = 10; xMm < cfg.widthMm; xMm += 10) {
        lines.push(`PP ${mm(xMm)},${heightDots - inset - mm(3)}:PRBOX ${Math.max(2, Math.round(dpm * 0.25))},${mm(3)},${Math.max(2, Math.round(dpm * 0.25))}`);
      }
      for (let yMm = 10; yMm < cfg.heightMm; yMm += 10) {
        lines.push(`PP ${inset},${dpY(yMm)}:PRLINE ${mm(3)},${Math.max(2, Math.round(dpm * 0.25))}`);
      }
      // Solid darkness block
      lines.push(`PP ${mm(6)},${dpY(23.5)}:PRBOX ${mm(24)},${mm(6)},${mm(3)}`);
      lines.push('ALIGN 7');
      lines.push('FONT "Swiss 721 Bold BT",10');
      lines.push(`PP ${mm(6)},${dpY(7.5)}:PT "PD45 CALIBRATION ${cfg.widthMm}x${cfg.heightMm}mm ${cfg.dpi}DPI"`);
      lines.push('FONT "Swiss 721 BT",7');
      lines.push(`PP ${mm(6)},${dpY(13)}:PT "DOTS ${widthDots}x${heightDots}  ${timestamp}"`);
      lines.push(`PP ${mm(34)},${dpY(19)}:PT "HEAD / DARKNESS TEST"`);

      const bcH = mm(Math.max(10, Math.min(14, cfg.heightMm * 0.28)));
      lines.push('ALIGN 1');
      lines.push(`BARSET "CODE128",2,1,${barMag},${bcH}`);
      lines.push('BARFONT ON');
      lines.push(`PP ${mm(8)},${mm(5)}:PB "${barcode}"`);
    } else if (isSmall) {
      lines.push('FONT "Swiss 721 Bold BT",8');
      lines.push(`PP ${mm(2)},${dpY(1.5)}:PT "${barcode}"`);
      lines.push('FONT "Swiss 721 BT",6');
      lines.push(`PP ${mm(2)},${dpY(5.5)}:PT "${ticket} ${milkType} ${route}"`);
      const bcH = mm(Math.max(8, cfg.heightMm - 14));
      lines.push('ALIGN 1');
      lines.push(`BARSET "CODE128",2,1,${barMag},${bcH}`);
      lines.push('BARFONT ON');
      lines.push(`PP ${mm(3)},${mm(3)}:PB "${barcode}"`);
    } else {
      lines.push('FONT "Swiss 721 Bold BT",12');
      lines.push(`PP ${mm(4)},${dpY(3)}:PT "${title}"`);
      lines.push('FONT "Swiss 721 Bold BT",10');
      lines.push(`PP ${mm(cfg.widthMm - 28)},${dpY(3.2)}:PT "${ticket}"`);
      lines.push(`PP ${mm(4)},${dpY(9)}:PRLINE ${widthDots - mm(8)},${Math.max(2, Math.round(dpm * 0.3))}`);

      lines.push('FONT "Swiss 721 BT",8');
      lines.push(`PP ${mm(4)},${dpY(11)}:PT "TANKER: ${tanker}   TYPE: ${milkType}   ROUTE: ${route}"`);
      lines.push(`PP ${mm(4)},${dpY(15.5)}:PT "${haulier}   ${timestamp}"`);
      if (extra) {
        lines.push(`PP ${mm(4)},${dpY(20)}:PT "${extra}"`);
      }

      const bcH = mm(Math.max(12, Math.min(22, cfg.heightMm - 32)));
      lines.push('ALIGN 1');
      lines.push(`BARSET "CODE128",2,1,${barMag},${bcH}`);
      lines.push('BARFONT ON');
      lines.push(`PP ${mm(8)},${mm(6)}:PB "${barcode}"`);
    }

    lines.push(`PF ${copies}`);
    const raw = lines.join('\r\n') + '\r\n';
    return { raw, display: raw };
  }

  function buildIplCommand(cfg) {
    const dpm = getDotsPerMm(cfg.dpi);
    const mm = (v) => Math.round(v * dpm);
    const widthDots = mm(cfg.widthMm);
    const heightDots = mm(cfg.heightMm);
    const copies = Math.max(1, Math.min(20, Number(cfg.copies) || 1));
    const barcode = sanitizeCode128B(cfg.barcode);
    const title = sanitizeCmdText(cfg.title, 34);
    const ticket = sanitizeCmdText(cfg.ticket, 20);
    const tanker = sanitizeCmdText(cfg.tanker, 20);
    const milkType = sanitizeCmdText(cfg.milkType, 12);
    const route = sanitizeCmdText(cfg.route, 12);
    const haulier = sanitizeCmdText(cfg.haulier, 34);
    const timestamp = sanitizeCmdText(cfg.timestamp || formatNowTimestamp(), 24);
    const isSmall = cfg.widthMm <= 60 || cfg.heightMm <= 30;
    const bw = isSmall ? (cfg.dpi === 300 ? 2 : 1) : (cfg.dpi === 300 ? 3 : 2);
    const bcH = mm(isSmall ? Math.max(8, cfg.heightMm - 14) : Math.max(12, Math.min(20, cfg.heightMm - 30)));

    const STX = '\x02';
    const ETX = '\x03';
    const ESC = '\x1B';
    const ETB = '\x17';
    const CAN = '\x18';
    const RS = '\x1E';

    const lines = [
      `${STX}${ESC}C${ETX}`,
      `${STX}${ESC}P${ETX}`,
      `${STX}E4;F4;${ETX}`
    ];

    if (cfg.preset === 'calibration') {
      const inset = mm(1.5);
      lines.push(`${STX}W0;o${inset},${inset};f0;l${widthDots - inset * 2};h${heightDots - inset * 2};w${Math.max(2, Math.round(dpm * 0.35))};${ETX}`);
      lines.push(`${STX}H1;o${mm(6)},${mm(7)};f0;c25;h1;w1;d3,PD45 IPL CAL ${cfg.widthMm}x${cfg.heightMm}mm ${cfg.dpi}DPI;${ETX}`);
      lines.push(`${STX}H2;o${mm(6)},${mm(13)};f0;c25;h1;w1;d3,DOTS ${widthDots}x${heightDots} ${timestamp};${ETX}`);
      lines.push(`${STX}W3;o${mm(6)},${mm(18)};f0;l${mm(26)};h${mm(5)};w${mm(5)};${ETX}`);
      lines.push(`${STX}B4;o${mm(8)},${mm(Math.max(25, cfg.heightMm - 22))};f0;c6,0;h${bcH};w${bw};i1;d3,${barcode};${ETX}`);
    } else if (isSmall) {
      lines.push(`${STX}H0;o${mm(2)},${mm(2)};f0;c25;h1;w1;d3,${barcode} ${milkType}/${route};${ETX}`);
      lines.push(`${STX}H1;o${mm(2)},${mm(6)};f0;c25;h1;w1;d3,${ticket} ${tanker};${ETX}`);
      lines.push(`${STX}B2;o${mm(3)},${mm(10)};f0;c6,0;h${bcH};w${bw};i1;d3,${barcode};${ETX}`);
    } else {
      lines.push(`${STX}H0;o${mm(4)},${mm(3)};f0;c25;h2;w1;d3,${title}  ${ticket};${ETX}`);
      lines.push(`${STX}H1;o${mm(4)},${mm(11)};f0;c25;h1;w1;d3,TANKER:${tanker} TYPE:${milkType} ROUTE:${route};${ETX}`);
      lines.push(`${STX}H2;o${mm(4)},${mm(16)};f0;c25;h1;w1;d3,${haulier} ${timestamp};${ETX}`);
      lines.push(`${STX}B3;o${mm(8)},${mm(24)};f0;c6,0;h${bcH};w${bw};i1;d3,${barcode};${ETX}`);
    }

    lines.push(`${STX}R;${ETX}`);
    lines.push(`${STX}${ESC}E4${CAN}${ETX}`);
    lines.push(`${STX}${RS}${copies}${ETB}${ETX}`);

    const raw = lines.join('\r\n') + '\r\n';
    return {
      raw,
      display: wireStringToDisplay(raw)
    };
  }

  function buildDplCommand(cfg) {
    // DPL uses 1/100 inch coordinates by default (origin bottom-left)
    const mmToCentiInch = (v) => Math.round((v / 25.4) * 100);
    const pad4 = (n) => String(Math.max(0, Math.min(9999, Math.round(n)))).padStart(4, '0');
    const pad3 = (n) => String(Math.max(0, Math.min(999, Math.round(n)))).padStart(3, '0');
    const pad2 = (n) => String(Math.max(0, Math.min(30, Math.round(n)))).padStart(2, '0');

    const heightCi = mmToCentiInch(cfg.heightMm);
    const widthCi = mmToCentiInch(cfg.widthMm);
    const dplY = (topMm) => Math.max(5, heightCi - mmToCentiInch(topMm));

    const heat = pad2(Number(cfg.darkness) || 15);
    const speedChar = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'][Math.max(0, Math.min(7, (Number(cfg.speed) || 4) - 2))];
    const copies4 = pad4(Math.max(1, Math.min(20, Number(cfg.copies) || 1)));

    const barcode = sanitizeCode128B(cfg.barcode);
    const title = sanitizeCmdText(cfg.title, 34);
    const ticket = sanitizeCmdText(cfg.ticket, 20);
    const tanker = sanitizeCmdText(cfg.tanker, 20);
    const milkType = sanitizeCmdText(cfg.milkType, 12);
    const route = sanitizeCmdText(cfg.route, 12);
    const haulier = sanitizeCmdText(cfg.haulier, 34);
    const timestamp = sanitizeCmdText(cfg.timestamp || formatNowTimestamp(), 24);
    const isSmall = cfg.widthMm <= 60 || cfg.heightMm <= 30;
    const barRatio = isSmall ? '11' : (cfg.dpi === 300 ? '32' : '22');
    const bcH = pad3(mmToCentiInch(isSmall ? Math.max(8, cfg.heightMm - 14) : Math.max(12, Math.min(20, cfg.heightMm - 30))));

    const STX = '\x02';
    const lines = [
      `${STX}L`,
      'D11',
      `H${heat}`,
      `P${speedChar}`
    ];

    if (cfg.preset === 'calibration') {
      lines.push(`1X11000${pad4(6)}${pad4(6)}B${pad3(widthCi - 12)}${pad3(heightCi - 12)}002002`);
      lines.push(`1211000${pad4(dplY(9))}${pad4(mmToCentiInch(6))}PD45 DPL CAL ${cfg.widthMm}x${cfg.heightMm}mm ${cfg.dpi}DPI`);
      lines.push(`1111000${pad4(dplY(15))}${pad4(mmToCentiInch(6))}HEAT:${heat} SPD:${cfg.speed}IPS ${timestamp}`);
      lines.push(`1X11000${pad4(dplY(24))}${pad4(mmToCentiInch(6))}L${pad3(mmToCentiInch(24))}${pad3(mmToCentiInch(5))}`);
      lines.push(`1E${barRatio}${bcH}${pad4(mmToCentiInch(5))}${pad4(mmToCentiInch(8))}${barcode}`);
    } else if (isSmall) {
      lines.push(`1111000${pad4(dplY(5))}${pad4(mmToCentiInch(2))}${barcode} ${milkType} ${route}`);
      lines.push(`1111000${pad4(dplY(9))}${pad4(mmToCentiInch(2))}${ticket} ${tanker}`);
      lines.push(`1E${barRatio}${bcH}${pad4(mmToCentiInch(3))}${pad4(mmToCentiInch(3))}${barcode}`);
    } else {
      lines.push(`1311000${pad4(dplY(8))}${pad4(mmToCentiInch(4))}${title}  ${ticket}`);
      lines.push(`1211000${pad4(dplY(14))}${pad4(mmToCentiInch(4))}TANKER:${tanker} TYPE:${milkType} ROUTE:${route}`);
      lines.push(`1111000${pad4(dplY(19))}${pad4(mmToCentiInch(4))}${haulier} ${timestamp}`);
      lines.push(`1E${barRatio}${bcH}${pad4(mmToCentiInch(6))}${pad4(mmToCentiInch(8))}${barcode}`);
    }

    lines.push(`Q${copies4}`);
    lines.push('E');

    const raw = lines.join('\r\n') + '\r\n';
    return {
      raw,
      display: wireStringToDisplay(raw)
    };
  }

  function buildCommand(lang, cfg) {
    switch (lang) {
      case 'dp':
        return buildDpCommand(cfg);
      case 'ipl':
        return buildIplCommand(cfg);
      case 'dpl':
        return buildDplCommand(cfg);
      case 'zpl':
      default:
        return buildZplCommand(cfg);
    }
  }

  /* ------------------------------------------------------------------------
     4. Visual HTML Label Builder (Live Preview + @media print)
     ------------------------------------------------------------------------ */
  function buildCalibrationSvg(cfg) {
    const w = Math.max(20, Number(cfg.widthMm) || 100);
    const h = Math.max(15, Number(cfg.heightMm) || 50);
    const dpm = getDotsPerMm(cfg.dpi);
    const wDots = Math.round(w * dpm);
    const hDots = Math.round(h * dpm);
    const bc = renderCode128BSvg(cfg.barcode, { height: 22, quietZone: 10 });
    const enc = bc.encoded;

    // Build ticks every 10mm along top & left
    let ticks = '';
    for (let x = 10; x < w; x += 10) {
      ticks += `<line x1="${x}" y1="1.5" x2="${x}" y2="4.5" stroke="#000" stroke-width="0.35"/>`;
      ticks += `<text x="${x + 0.7}" y="5.2" font-size="2.2" font-family="monospace" font-weight="700">${x}</text>`;
    }
    for (let y = 10; y < h; y += 10) {
      ticks += `<line x1="1.5" y1="${y}" x2="4.5" y2="${y}" stroke="#000" stroke-width="0.35"/>`;
      ticks += `<text x="5.1" y="${y + 0.8}" font-size="2" font-family="monospace" font-weight="700">${y}</text>`;
    }

    // Darkness ladder bars
    let ladder = '';
    const ladderY = Math.min(h * 0.36, 18);
    const ladderH = Math.min(h * 0.13, 6);
    ladder += `<rect x="6" y="${ladderY}" width="${Math.min(24, w * 0.24)}" height="${ladderH}" fill="#000"/>`;
    const ladderStart = Math.min(32, w * 0.33);
    for (let i = 0; i < 12; i++) {
      const lx = ladderStart + i * 2;
      if (lx + 1 < w - 28) {
        ladder += `<rect x="${lx}" y="${ladderY}" width="1" height="${ladderH}" fill="#000"/>`;
      }
    }

    // Inline barcode bars in mm space
    const bcBoxW = w - 16;
    const bcBoxY = Math.max(ladderY + ladderH + 2.5, h - 18);
    const bcBoxH = Math.max(7, Math.min(11, h - bcBoxY - 5));
    const totalMod = enc.totalModules + enc.quietZoneModules * 2;
    const modMm = bcBoxW / totalMod;
    let bx = 8 + enc.quietZoneModules * modMm;
    let barRects = '';
    for (let i = 0; i < enc.widths.length; i++) {
      const bw = enc.widths[i] * modMm;
      if (i % 2 === 0) {
        barRects += `<rect x="${bx.toFixed(3)}" y="${bcBoxY.toFixed(2)}" width="${bw.toFixed(3)}" height="${bcBoxH.toFixed(2)}" fill="#000"/>`;
      }
      bx += bw;
    }

    return {
      encoded: enc,
      html: `<div class="cal-inner"><svg class="cal-svg" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" shape-rendering="crispEdges">
        <rect x="0" y="0" width="${w}" height="${h}" fill="#FFFFFF"/>
        <rect x="1.5" y="1.5" width="${w - 3}" height="${h - 3}" fill="none" stroke="#000" stroke-width="0.45"/>
        ${ticks}
        <text x="6" y="10.2" font-size="3.4" font-family="sans-serif" font-weight="800">PD45 CALIBRATION ${w}×${h}mm @ ${cfg.dpi} DPI</text>
        <text x="6" y="14.2" font-size="2.3" font-family="monospace" font-weight="700">DOTS: ${wDots}×${hDots} · DARK:${cfg.darkness} · SPD:${cfg.speed}IPS</text>
        ${ladder}
        <text x="${Math.min(w - 26, ladderStart + 26)}" y="${(ladderY + ladderH * 0.68).toFixed(2)}" font-size="2.2" font-family="monospace" font-weight="700">DARKNESS BAR</text>
        ${barRects}
        <text x="${(w / 2).toFixed(2)}" y="${(bcBoxY + bcBoxH + 3.1).toFixed(2)}" text-anchor="middle" font-size="2.8" font-family="monospace" font-weight="700">${escapeXml(enc.text)}</text>
      </svg></div>`
    };
  }

  function buildVisualLabelHtml(cfg) {
    if (cfg.preset === 'calibration') {
      return buildCalibrationSvg(cfg);
    }

    const isSmall = cfg.widthMm <= 60 || cfg.heightMm <= 30;
    const isTall = cfg.heightMm >= 65;
    const bcHeight = isSmall ? 28 : (isTall ? 56 : 44);
    const { encoded, svg } = renderCode128BSvg(cfg.barcode, { height: bcHeight, quietZone: 10 });

    if (isSmall) {
      return {
        encoded,
        html: `<div class="lbl-inner" style="font-size: 9px; padding: 3%;">
          <div class="lbl-header" style="border-bottom-width: 1px;">
            <span class="lbl-title" style="font-size: 1.15em;">${escapeXml(encoded.text)}</span>
            <span class="lbl-pill" style="font-size: 0.9em;">${escapeXml(cfg.milkType)} · ${escapeXml(cfg.route)}</span>
          </div>
          <div class="lbl-extra-line" style="border:none; padding:0; font-size:0.88em;">
            ${escapeXml(cfg.ticket)} · ${escapeXml(cfg.tanker)}
          </div>
          <div class="lbl-barcode-wrap">
            ${svg}
            <div class="lbl-barcode-text" style="font-size: 0.95em;">${escapeXml(encoded.text)}</div>
          </div>
        </div>`
      };
    }

    const baseFont = isTall ? '12.5px' : '11px';
    return {
      encoded,
      html: `<div class="lbl-inner" style="font-size: ${baseFont};">
        <div>
          <div class="lbl-header">
            <span class="lbl-title" style="font-size: 1.3em;">${escapeXml(cfg.title)}</span>
            <span class="lbl-pill" style="font-size: 1.05em;">${escapeXml(cfg.ticket)}</span>
          </div>
          <div class="lbl-meta-grid" style="margin-top: 4px;">
            <div class="lbl-meta-cell">
              <span class="lbl-k">Tanker</span>
              <span class="lbl-v" style="font-size: 1.05em;">${escapeXml(cfg.tanker)}</span>
            </div>
            <div class="lbl-meta-cell">
              <span class="lbl-k">Milk Type</span>
              <span class="lbl-v" style="font-size: 1.05em;">${escapeXml(cfg.milkType)}</span>
            </div>
            <div class="lbl-meta-cell">
              <span class="lbl-k">Route</span>
              <span class="lbl-v" style="font-size: 1.05em;">${escapeXml(cfg.route)}</span>
            </div>
          </div>
          <div class="lbl-meta-grid" style="grid-template-columns: 1.4fr 1fr; margin-top: 3px;">
            <div class="lbl-meta-cell">
              <span class="lbl-k">Haulier / Lab</span>
              <span class="lbl-v" style="font-size: 0.92em;">${escapeXml(cfg.haulier)}</span>
            </div>
            <div class="lbl-meta-cell">
              <span class="lbl-k">Timestamp</span>
              <span class="lbl-v" style="font-size: 0.92em;">${escapeXml(cfg.timestamp)}</span>
            </div>
          </div>
          ${cfg.extra ? `<div class="lbl-extra-line" style="margin-top: 3px; font-size: 0.88em;">${escapeXml(cfg.extra)}</div>` : ''}
        </div>
        <div class="lbl-barcode-wrap" style="margin-top: 4px;">
          ${svg}
          <div class="lbl-barcode-text" style="font-size: 1.05em;">${escapeXml(encoded.text)}</div>
        </div>
      </div>`
    };
  }

  /* ------------------------------------------------------------------------
     5. Browser Application Controller (DOM + WebUSB + Web Serial + Bridge)
     ------------------------------------------------------------------------ */
  const USB_CLASS_NAMES = {
    0x00: 'Per-Interface',
    0x02: 'CDC Communications',
    0x03: 'HID',
    0x07: 'Printer (0x07)',
    0x08: 'Mass Storage',
    0x0A: 'CDC-Data',
    0xFF: 'Vendor Specific'
  };

  const HONEYWELL_USB_FILTERS = [
    { vendorId: 0x0536 }, // Honeywell (Hand Held Products / Datamax-O'Neil / PD45)
    { vendorId: 0x067E }, // Intermec
    { vendorId: 0x0C2E }  // Honeywell Scanning & Mobility
  ];

  const SCORECARD_ITEMS = [
    { id: 'browser_print', label: 'Browser Print' },
    { id: 'webusb', label: 'WebUSB' },
    { id: 'web_serial', label: 'Web Serial' },
    { id: 'zsim2_zpl', label: 'ZSim2 / ZPL' },
    { id: 'direct_protocol', label: 'Direct Protocol' },
    { id: 'lan_bridge', label: 'LAN / Bridge' }
  ];

  const STORAGE_KEY = 'pd45_print_test_state_v1';

  function initBrowserApp() {
    const state = {
      preset: 'milk_sample',
      dpi: 203,
      widthMm: 100,
      heightMm: 50,
      copies: 1,
      darkness: 15,
      speed: 4,
      lang: 'zpl',
      barcode: PRESETS.milk_sample.barcode,
      title: PRESETS.milk_sample.title,
      ticket: PRESETS.milk_sample.ticket,
      tanker: PRESETS.milk_sample.tanker,
      milkType: PRESETS.milk_sample.milkType,
      route: PRESETS.milk_sample.route,
      haulier: PRESETS.milk_sample.haulier,
      extra: PRESETS.milk_sample.extra,
      timestamp: formatNowTimestamp(),
      payloadEdited: false,
      lanIp: '172.20.5.74',
      lanPort: 5130,
      cupsQueue: 'Honeywell_PD45',
      scorecard: {},
      notes: '',
      diagnostics: [],
      logs: [],
      usb: {
        device: null,
        interfaces: [],
        activeInterfaceIndex: -1,
        claimedInterfaceNumber: null,
        summary: null
      },
      serial: {
        port: null,
        reader: null,
        keepReading: false,
        summary: null
      }
    };

    SCORECARD_ITEMS.forEach((item) => {
      state.scorecard[item.id] = 'untested';
    });

    // Load persisted scorecard + hardware notes
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
      if (saved && typeof saved === 'object') {
        if (saved.scorecard) {
          SCORECARD_ITEMS.forEach((item) => {
            if (['untested', 'pass', 'fail'].includes(saved.scorecard[item.id])) {
              state.scorecard[item.id] = saved.scorecard[item.id];
            }
          });
        }
        if (typeof saved.notes === 'string') {
          state.notes = saved.notes;
        }
      }
    } catch (_) {
      // Ignore storage errors in restricted browsing modes
    }

    function persistScorecard() {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify({
          scorecard: state.scorecard,
          notes: state.notes
        }));
      } catch (_) {}
    }

    // DOM References
    const $ = (id) => document.getElementById(id);
    const el = {
      envOriginBadge: $('env-origin-badge'),
      envDpiBadge: $('env-dpi-badge'),
      diagGrid: $('diag-grid'),
      btnRerunDiag: $('btn-rerun-diag'),
      previewSpecBadge: $('preview-spec-badge'),
      liveLabelPreview: $('live-label-preview'),
      barcodeMetaInfo: $('barcode-meta-info'),
      driverSizeHint: $('driver-size-hint'),
      dynamicPageStyle: $('dynamic-page-style'),
      printSheet: $('print-sheet'),

      inputWidth: $('input-width'),
      inputHeight: $('input-height'),
      inputCopies: $('input-copies'),
      inputDarkness: $('input-darkness'),
      inputSpeed: $('input-speed'),

      fieldBarcode: $('field-barcode'),
      fieldTitle: $('field-title'),
      fieldTicket: $('field-ticket'),
      fieldTanker: $('field-tanker'),
      fieldMilkType: $('field-milktype'),
      fieldRoute: $('field-route'),
      fieldHaulier: $('field-haulier'),
      fieldTimestamp: $('field-timestamp'),
      fieldExtra: $('field-extra'),
      btnRefreshTime: $('btn-refresh-time'),

      btnDriverPrint: $('btn-driver-print'),
      btnDriverPrint2: $('btn-driver-print-2'),
      btnCalibrationPrint: $('btn-calibration-print'),
      btnCalibrationPrint2: $('btn-calibration-print-2'),

      usbStatusBadge: $('usb-status-badge'),
      btnUsbConnectFiltered: $('btn-usb-connect-filtered'),
      btnUsbConnectAny: $('btn-usb-connect-any'),
      btnUsbDisconnect: $('btn-usb-disconnect'),
      btnUsbSend: $('btn-usb-send'),
      btnUsbQuery: $('btn-usb-query'),
      usbDevicePanel: $('usb-device-panel'),
      usbDeviceKv: $('usb-device-kv'),
      usbInterfaceSelect: $('usb-interface-select'),
      usbErrorCallout: $('usb-error-callout'),

      serialStatusBadge: $('serial-status-badge'),
      serialBaud: $('serial-baud'),
      btnSerialConnect: $('btn-serial-connect'),
      btnSerialDisconnect: $('btn-serial-disconnect'),
      btnSerialSend: $('btn-serial-send'),
      btnSerialQuery: $('btn-serial-query'),
      serialDevicePanel: $('serial-device-panel'),
      serialDeviceKv: $('serial-device-kv'),
      serialErrorCallout: $('serial-error-callout'),

      payloadBytesBadge: $('payload-bytes-badge'),
      langStatusHint: $('lang-status-hint'),
      payloadEditedBadge: $('payload-edited-badge'),
      btnResetPayload: $('btn-reset-payload'),
      rawPayloadEditor: $('raw-payload-editor'),
      btnCopyRaw: $('btn-copy-raw'),
      btnDownloadRaw: $('btn-download-raw'),

      lanIp: $('lan-ip'),
      lanPort: $('lan-port'),
      cupsQueue: $('cups-queue'),
      cliNc: $('cli-nc'),
      cliPs: $('cli-ps'),
      cliCups: $('cli-cups'),

      bridgeUrl: $('bridge-url'),
      bridgeContentType: $('bridge-content-type'),
      btnBridgePost: $('btn-bridge-post'),
      btnBridgeQuery: $('btn-bridge-query'),
      bridgeResultCallout: $('bridge-result-callout'),

      scorecardList: $('scorecard-list'),
      hardwareNotes: $('hardware-notes'),
      btnExportReport: $('btn-export-report'),
      btnResetScorecard: $('btn-reset-scorecard'),
      btnClearLog: $('btn-clear-log'),
      consoleLog: $('console-log'),
      footerUa: $('footer-ua')
    };

    /* ---- Logging ---- */
    function formatLogTime() {
      const d = new Date();
      const pad = (n, l) => String(n).padStart(l || 2, '0');
      return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}.${pad(d.getMilliseconds(), 3)}`;
    }

    function log(level, message) {
      const entry = { ts: formatLogTime(), level, message: String(message) };
      state.logs.push(entry);
      if (state.logs.length > 400) {
        state.logs.shift();
      }
      const line = document.createElement('div');
      line.className = 'log-line';
      line.innerHTML = `<span class="log-ts">${entry.ts}</span><span class="log-lvl ${entry.level}">${entry.level}</span><span class="log-msg">${escapeXml(entry.message)}</span>`;
      el.consoleLog.appendChild(line);
      el.consoleLog.scrollTop = el.consoleLog.scrollHeight;
    }

    /* ---- Diagnostics ---- */
    function runDiagnostics() {
      const isHttps = window.location.protocol === 'https:';
      const isLocalhost = ['localhost', '127.0.0.1', '[::1]'].includes(window.location.hostname);
      const secureOk = Boolean(window.isSecureContext);
      const printOk = typeof window.print === 'function';
      const usbOk = typeof navigator !== 'undefined' && 'usb' in navigator;
      const serialOk = typeof navigator !== 'undefined' && 'serial' in navigator;
      const btOk = typeof navigator !== 'undefined' && 'bluetooth' in navigator;
      const clipOk = Boolean(navigator.clipboard && typeof navigator.clipboard.writeText === 'function');
      const dlOk = typeof Blob !== 'undefined' && typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function';

      const ua = navigator.userAgent || '';
      const isSafari = /Safari/i.test(ua) && !/Chrome|Chromium|Edg|OPR/i.test(ua);
      const isFirefox = /Firefox/i.test(ua);
      const isIOS = /iPad|iPhone|iPod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

      const items = [
        {
          name: 'Secure Context',
          status: secureOk ? 'ok' : 'err',
          label: secureOk ? (isHttps ? 'HTTPS Active' : (isLocalhost ? 'Localhost OK' : 'Secure')) : 'Insecure HTTP',
          note: secureOk
            ? 'Unlocks WebUSB & Web Serial APIs'
            : 'Open via HTTPS (GitHub Pages) to unlock USB/Serial'
        },
        {
          name: 'OS Driver Print',
          status: printOk ? 'ok' : 'err',
          label: printOk ? 'window.print()' : 'Unavailable',
          note: 'Works with macOS CUPS, Windows InterDriver & AirPrint'
        },
        {
          name: 'WebUSB',
          status: usbOk && secureOk ? 'ok' : (usbOk ? 'warn' : 'err'),
          label: usbOk ? (secureOk ? 'Supported' : 'Needs HTTPS') : 'Not Supported',
          note: usbOk
            ? 'Chrome / Edge desktop & Android USB-OTG'
            : (isSafari || isIOS ? 'Safari / iOS lacks WebUSB — use Driver Print' : (isFirefox ? 'Firefox lacks WebUSB — use Chrome/Edge' : 'Use Chrome or Edge'))
        },
        {
          name: 'Web Serial',
          status: serialOk && secureOk ? 'ok' : (serialOk ? 'warn' : 'err'),
          label: serialOk ? (secureOk ? 'Supported' : 'Needs HTTPS') : 'Not Supported',
          note: serialOk
            ? 'USB Virtual COM (CDC) & RS-232 adapters'
            : 'Desktop Chrome / Edge only (not Safari/iOS)'
        },
        {
          name: 'Web Bluetooth',
          status: btOk && secureOk ? 'ok' : 'warn',
          label: btOk ? (secureOk ? 'Available' : 'Needs HTTPS') : 'Not Available',
          note: btOk ? 'BLE GATT API present' : 'Not required for wired PD45 USB/LAN'
        },
        {
          name: 'Clipboard & Files',
          status: clipOk && dlOk ? 'ok' : (dlOk ? 'warn' : 'err'),
          label: clipOk && dlOk ? 'Full Support' : (dlOk ? 'Download Only' : 'Limited'),
          note: 'Copy raw commands & download .zpl/.dp/.md'
        }
      ];

      state.diagnostics = items;
      el.envOriginBadge.textContent = `${window.location.protocol.replace(':', '').toUpperCase()} · ${window.location.host || 'local file'}`;
      el.footerUa.textContent = ua.length > 86 ? ua.slice(0, 86) + '…' : ua;

      el.diagGrid.innerHTML = items.map((d) => `
        <div class="diag-item">
          <div class="diag-top">
            <span class="diag-name">${escapeXml(d.name)}</span>
            <span class="diag-dot ${d.status}" title="${escapeXml(d.label)}"></span>
          </div>
          <span class="diag-status ${d.status}">${escapeXml(d.label)}</span>
          <span class="diag-note">${escapeXml(d.note)}</span>
        </div>
      `).join('');

      log('INFO', `Diagnostics complete: SecureContext=${secureOk}, Print=${printOk}, WebUSB=${usbOk}, WebSerial=${serialOk}, WebBT=${btOk}`);
    }

    /* ---- Config & Rendering ---- */
    function getConfigSnapshot() {
      return {
        preset: state.preset,
        dpi: state.dpi,
        widthMm: state.widthMm,
        heightMm: state.heightMm,
        copies: state.copies,
        darkness: state.darkness,
        speed: state.speed,
        barcode: state.barcode,
        title: state.title,
        ticket: state.ticket,
        tanker: state.tanker,
        milkType: state.milkType,
        route: state.route,
        haulier: state.haulier,
        extra: state.extra,
        timestamp: state.timestamp
      };
    }

    function updateDynamicPageCss(widthMm, heightMm) {
      el.dynamicPageStyle.textContent = `@page { size: ${widthMm}mm ${heightMm}mm; margin: 0; }`;
      document.documentElement.style.setProperty('--print-w', `${widthMm}mm`);
      document.documentElement.style.setProperty('--print-h', `${heightMm}mm`);
    }

    function updatePreviewAndCommands() {
      const cfg = getConfigSnapshot();
      const dpm = getDotsPerMm(cfg.dpi);
      const wDots = Math.round(cfg.widthMm * dpm);
      const hDots = Math.round(cfg.heightMm * dpm);

      el.envDpiBadge.textContent = `${cfg.dpi} dpi · ${wDots}×${hDots} dots`;
      el.previewSpecBadge.textContent = `${cfg.widthMm} × ${cfg.heightMm} mm · ${wDots} × ${hDots} dots`;
      el.driverSizeHint.textContent = `${cfg.widthMm} × ${cfg.heightMm} mm`;

      // Scale preview card to exact 1:1 aspect ratio inside stage (max 420px wide, max 290px tall)
      const maxW = 430;
      const maxH = 290;
      const scale = Math.min(maxW / cfg.widthMm, maxH / cfg.heightMm, 4.4);
      const pxW = Math.round(cfg.widthMm * scale);
      const pxH = Math.round(cfg.heightMm * scale);
      el.liveLabelPreview.style.width = `${pxW}px`;
      el.liveLabelPreview.style.height = `${pxH}px`;

      const visual = buildVisualLabelHtml(cfg);
      el.liveLabelPreview.innerHTML = visual.html;
      el.barcodeMetaInfo.textContent = `Code 128B · "${visual.encoded.text}" · Checksum ${visual.encoded.checksum} (mod 103) · ${visual.encoded.totalModules} modules + 10X QZ`;

      updateDynamicPageCss(cfg.widthMm, cfg.heightMm);

      // Update raw payload unless user manually edited it
      if (!state.payloadEdited) {
        const built = buildCommand(state.lang, cfg);
        el.rawPayloadEditor.value = built.display;
      }
      updatePayloadMetrics();
      updateCliHelpers();
    }

    function updatePayloadMetrics() {
      const meta = LANG_META[state.lang];
      const { bytes } = getPayloadWireBytes(el.rawPayloadEditor.value, state.lang);
      el.payloadBytesBadge.textContent = `${bytes.length} bytes`;
      el.langStatusHint.innerHTML = `Status query (${escapeXml(meta.name)}): <code class="mono">${escapeXml(meta.statusDisplay)}</code>`;
      el.btnDownloadRaw.textContent = `Download .${meta.ext}`;
      el.payloadEditedBadge.classList.toggle('hidden', !state.payloadEdited);
    }

    function updateCliHelpers() {
      const meta = LANG_META[state.lang];
      const filename = `pd45-test.${meta.ext}`;
      const ip = (el.lanIp.value || '172.20.5.74').trim();
      const port = Number(el.lanPort.value) || 5130;
      const queue = (el.cupsQueue.value || 'Honeywell_PD45').trim();
      el.cliNc.textContent = `nc -w 3 ${ip} ${port} < ${filename}`;
      if (el.cliPs) {
        el.cliPs.textContent = `powershell -c "$c=[Net.Sockets.TcpClient]::new('${ip}',${port});$s=$c.GetStream();$b=[IO.File]::ReadAllBytes('${filename}');$s.Write($b,0,$b.Length);$s.Close();$c.Close()"`;
      }
      el.cliCups.textContent = `lp -d ${queue} -o raw ${filename}`;
    }

    function applyPreset(presetId) {
      const p = PRESETS[presetId];
      if (!p) return;
      state.preset = p.id;
      state.widthMm = p.widthMm;
      state.heightMm = p.heightMm;
      state.barcode = p.id === 'calibration' ? `PD45-CAL-${state.dpi}` : p.barcode;
      state.title = p.title;
      state.ticket = p.ticket;
      state.tanker = p.id === 'calibration' ? `${state.dpi} DPI` : p.tanker;
      state.milkType = p.milkType;
      state.route = p.route;
      state.haulier = p.haulier;
      state.extra = p.extra;
      state.timestamp = formatNowTimestamp();
      state.payloadEdited = false;

      syncInputsFromState();
      updatePresetButtons();
      updateSizeChips();
      updatePreviewAndCommands();
      log('INFO', `Preset selected: ${p.name} (${p.widthMm}×${p.heightMm} mm)`);
    }

    function syncInputsFromState() {
      el.inputWidth.value = state.widthMm;
      el.inputHeight.value = state.heightMm;
      el.inputCopies.value = state.copies;
      el.inputDarkness.value = state.darkness;
      el.inputSpeed.value = state.speed;

      el.fieldBarcode.value = state.barcode;
      el.fieldTitle.value = state.title;
      el.fieldTicket.value = state.ticket;
      el.fieldTanker.value = state.tanker;
      el.fieldMilkType.value = state.milkType;
      el.fieldRoute.value = state.route;
      el.fieldHaulier.value = state.haulier;
      el.fieldTimestamp.value = state.timestamp;
      el.fieldExtra.value = state.extra;
    }

    function updatePresetButtons() {
      document.querySelectorAll('.preset-btn').forEach((btn) => {
        btn.classList.toggle('active', btn.dataset.preset === state.preset);
      });
    }

    function updateSizeChips() {
      const current = `${state.widthMm}x${state.heightMm}`;
      document.querySelectorAll('.chip[data-size]').forEach((chip) => {
        chip.classList.toggle('active', chip.dataset.size === current);
      });
    }

    /* ---- Transport 1: OS Driver Print ---- */
    function triggerBrowserPrint(forceCalibration) {
      const cfg = getConfigSnapshot();
      if (forceCalibration) {
        cfg.preset = 'calibration';
        cfg.barcode = `PD45-CAL-${cfg.dpi}`;
        cfg.copies = 1;
      }
      updateDynamicPageCss(cfg.widthMm, cfg.heightMm);
      const visual = buildVisualLabelHtml(cfg);
      const copies = Math.max(1, Math.min(20, Number(cfg.copies) || 1));

      let pagesHtml = '';
      for (let i = 0; i < copies; i++) {
        pagesHtml += `<div class="print-label-page"><div class="thermal-label">${visual.html}</div></div>`;
      }
      el.printSheet.innerHTML = pagesHtml;

      log('INFO', `Invoking window.print() — ${forceCalibration ? 'Calibration Label' : cfg.preset}, ${cfg.widthMm}×${cfg.heightMm} mm, copies=${copies}`);
      window.print();
    }

    /* ---- Transport 2: Direct Raw WebUSB ---- */
    function formatHex16(num) {
      if (typeof num !== 'number') return '—';
      return '0x' + num.toString(16).toUpperCase().padStart(4, '0');
    }

    function setUsbBadge(text, variant) {
      el.usbStatusBadge.textContent = text;
      el.usbStatusBadge.className = `badge badge-${variant}`;
    }

    function showUsbError(title, htmlBody) {
      el.usbErrorCallout.innerHTML = `<strong>${escapeXml(title)}</strong><div>${htmlBody}</div>`;
      el.usbErrorCallout.classList.remove('hidden');
    }

    function hideUsbError() {
      el.usbErrorCallout.classList.add('hidden');
      el.usbErrorCallout.innerHTML = '';
    }

    function inspectUsbInterfaces(device) {
      const list = [];
      if (!device || !device.configuration) return list;
      for (const iface of device.configuration.interfaces) {
        for (const alt of iface.alternates) {
          const outEp = alt.endpoints.find((ep) => ep.direction === 'out' && ep.type === 'bulk') || null;
          const inEp = alt.endpoints.find((ep) => ep.direction === 'in' && ep.type === 'bulk') || null;
          list.push({
            interfaceNumber: iface.interfaceNumber,
            alternateSetting: alt.alternateSetting,
            interfaceClass: alt.interfaceClass,
            interfaceSubclass: alt.interfaceSubclass,
            interfaceProtocol: alt.interfaceProtocol,
            className: USB_CLASS_NAMES[alt.interfaceClass] || `Class 0x${alt.interfaceClass.toString(16).toUpperCase().padStart(2, '0')}`,
            endpoints: alt.endpoints,
            bulkOut: outEp ? outEp.endpointNumber : null,
            bulkIn: inEp ? inEp.endpointNumber : null
          });
        }
      }
      return list;
    }

    function renderUsbDevicePanel() {
      const dev = state.usb.device;
      if (!dev) {
        el.usbDevicePanel.classList.add('hidden');
        return;
      }
      const active = state.usb.interfaces[state.usb.activeInterfaceIndex] || null;
      const kvs = [
        ['Product', dev.productName || 'Unknown USB Device'],
        ['Manufacturer', dev.manufacturerName || '—'],
        ['VID / PID', `${formatHex16(dev.vendorId)} / ${formatHex16(dev.productId)}`],
        ['Serial Number', dev.serialNumber || '—'],
        ['Configuration', dev.configuration ? `#${dev.configuration.configurationValue} (${state.usb.interfaces.length} alt-ifaces)` : 'None'],
        ['Active Endpoints', active ? `OUT EP${active.bulkOut ?? '—'} · IN EP${active.bulkIn ?? '—'}` : 'None']
      ];

      state.usb.summary = {
        product: dev.productName || 'Unknown',
        manufacturer: dev.manufacturerName || '—',
        vid: formatHex16(dev.vendorId),
        pid: formatHex16(dev.productId),
        serial: dev.serialNumber || '—',
        endpoints: active ? `OUT EP${active.bulkOut ?? '—'} / IN EP${active.bulkIn ?? '—'}` : 'None'
      };

      el.usbDeviceKv.innerHTML = kvs.map(([k, v]) => `
        <div class="kv-item">
          <span class="kv-k">${escapeXml(k)}</span>
          <span class="kv-v mono" title="${escapeXml(v)}">${escapeXml(v)}</span>
        </div>
      `).join('');

      el.usbInterfaceSelect.innerHTML = state.usb.interfaces.map((item, idx) => {
        const label = `IF #${item.interfaceNumber} (Alt ${item.alternateSetting}) · ${item.className} · OUT:${item.bulkOut ?? 'none'} IN:${item.bulkIn ?? 'none'}`;
        return `<option value="${idx}" ${idx === state.usb.activeInterfaceIndex ? 'selected' : ''}>${escapeXml(label)}</option>`;
      }).join('');

      el.usbDevicePanel.classList.remove('hidden');
    }

    async function claimUsbInterfaceByIndex(idx) {
      const dev = state.usb.device;
      const target = state.usb.interfaces[idx];
      if (!dev || !target) return false;

      try {
        if (state.usb.claimedInterfaceNumber !== null && state.usb.claimedInterfaceNumber !== target.interfaceNumber) {
          try {
            await dev.releaseInterface(state.usb.claimedInterfaceNumber);
          } catch (_) {}
          state.usb.claimedInterfaceNumber = null;
        }

        await dev.claimInterface(target.interfaceNumber);
        state.usb.claimedInterfaceNumber = target.interfaceNumber;
        if (target.alternateSetting > 0) {
          await dev.selectAlternateInterface(target.interfaceNumber, target.alternateSetting);
        }
        state.usb.activeInterfaceIndex = idx;
        hideUsbError();
        renderUsbDevicePanel();

        const canSend = target.bulkOut !== null;
        el.btnUsbSend.disabled = !canSend;
        el.btnUsbQuery.disabled = !canSend;
        setUsbBadge(`Claimed IF #${target.interfaceNumber}`, canSend ? 'green' : 'amber');
        log('OK', `WebUSB claimed Interface #${target.interfaceNumber} (${target.className}) — Bulk OUT EP${target.bulkOut ?? 'none'}, Bulk IN EP${target.bulkIn ?? 'none'}`);
        return true;
      } catch (err) {
        const msg = err && err.message ? err.message : String(err);
        const name = err && err.name ? err.name : 'Error';
        log('ERR', `WebUSB claimInterface(#${target.interfaceNumber}) failed: ${name}: ${msg}`);
        setUsbBadge('Claim Blocked by OS', 'amber');
        el.btnUsbSend.disabled = true;
        el.btnUsbQuery.disabled = true;

        showUsbError(
          `OS Driver Owns USB Interface #${target.interfaceNumber} (${name})`,
          `${escapeXml(msg)}
          <ul>
            <li><strong>Why this happens:</strong> macOS CUPS (<code>AppleUSBPrinter</code>) and Windows <code>usbprint.sys</code> exclusively lock USB Printer Class (<code>0x07</code>) devices as soon as you plug them in.</li>
            <li><strong>Fastest path:</strong> Use <strong>Transport 1 (OS Driver Print)</strong> above, or download raw commands and send via <code>lp -d Honeywell_PD45 -o raw</code> / LAN TCP <code>9100</code>.</li>
            <li><strong>Serial path:</strong> Switch the PD45 USB setting to <em>USB Virtual COM (CDC)</em> and use <strong>Transport 3 (Web Serial)</strong>.</li>
            <li><strong>Windows raw WebUSB:</strong> Replace <code>usbprint.sys</code> with <strong>WinUSB</strong> using Zadig (note: this disables the standard Windows printer driver until reverted).</li>
          </ul>`
        );
        return false;
      }
    }

    async function connectWebUsb(filtered) {
      hideUsbError();
      if (!('usb' in navigator)) {
        showUsbError('WebUSB Not Supported', 'This browser does not implement <code>navigator.usb</code>. Open this HTTPS page in desktop Chrome, Edge, or Android Chrome.');
        log('ERR', 'WebUSB requested but navigator.usb is unavailable.');
        return;
      }
      if (!window.isSecureContext) {
        showUsbError('HTTPS Required', 'WebUSB requires a Secure Context (HTTPS or localhost).');
        log('ERR', 'WebUSB blocked: page is not in a secure context.');
        return;
      }

      try {
        const options = filtered ? { filters: HONEYWELL_USB_FILTERS } : { filters: [] };
        log('INFO', `Opening WebUSB device picker (${filtered ? 'Honeywell/Intermec VIDs 0x0536, 0x067E, 0x0C2E' : 'Unfiltered — all USB devices'})...`);
        const device = await navigator.usb.requestDevice(options);

        // Close any previous handle cleanly
        if (state.usb.device && state.usb.device !== device) {
          await disconnectWebUsb(true);
        }

        await device.open();
        if (device.configuration === null) {
          await device.selectConfiguration(1);
        }

        state.usb.device = device;
        state.usb.interfaces = inspectUsbInterfaces(device);
        el.btnUsbDisconnect.disabled = false;

        log('OK', `WebUSB opened: ${device.productName || 'USB Device'} (${formatHex16(device.vendorId)}:${formatHex16(device.productId)}, SN: ${device.serialNumber || 'n/a'})`);

        const preferredIdx = state.usb.interfaces.findIndex((i) => i.bulkOut !== null);
        state.usb.activeInterfaceIndex = preferredIdx >= 0 ? preferredIdx : (state.usb.interfaces.length > 0 ? 0 : -1);
        renderUsbDevicePanel();

        if (state.usb.activeInterfaceIndex >= 0) {
          await claimUsbInterfaceByIndex(state.usb.activeInterfaceIndex);
        } else {
          setUsbBadge('No Interfaces', 'amber');
          log('WARN', 'Device opened, but no USB interfaces were exposed in configuration #1.');
        }
      } catch (err) {
        const name = err && err.name ? err.name : 'Error';
        const msg = err && err.message ? err.message : String(err);
        if (name === 'NotFoundError') {
          log('INFO', 'WebUSB picker cancelled (no device selected).');
        } else {
          log('ERR', `WebUSB connect error: ${name}: ${msg}`);
          showUsbError(`WebUSB Error (${name})`, escapeXml(msg));
        }
      }
    }

    async function disconnectWebUsb(silent) {
      const dev = state.usb.device;
      if (dev) {
        try {
          if (state.usb.claimedInterfaceNumber !== null) {
            await dev.releaseInterface(state.usb.claimedInterfaceNumber);
          }
        } catch (_) {}
        try {
          if (dev.opened) await dev.close();
        } catch (_) {}
      }
      state.usb.device = null;
      state.usb.interfaces = [];
      state.usb.activeInterfaceIndex = -1;
      state.usb.claimedInterfaceNumber = null;

      el.usbDevicePanel.classList.add('hidden');
      el.btnUsbDisconnect.disabled = true;
      el.btnUsbSend.disabled = true;
      el.btnUsbQuery.disabled = true;
      setUsbBadge('Disconnected', 'neutral');
      if (!silent) log('INFO', 'WebUSB device disconnected.');
    }

    async function sendWebUsbRaw(bytes, description) {
      const dev = state.usb.device;
      const active = state.usb.interfaces[state.usb.activeInterfaceIndex];
      if (!dev || !active || active.bulkOut === null) {
        log('WARN', 'Cannot send over WebUSB: no claimed Bulk OUT endpoint.');
        return false;
      }
      try {
        const t0 = performance.now();
        const res = await dev.transferOut(active.bulkOut, bytes);
        const dt = (performance.now() - t0).toFixed(1);
        log('TX', `WebUSB EP${active.bulkOut} (${description}): status=${res.status}, bytesWritten=${res.bytesWritten}/${bytes.length} (${dt} ms)`);
        return res.status === 'ok';
      } catch (err) {
        log('ERR', `WebUSB transferOut failed: ${err.name || 'Error'}: ${err.message || err}`);
        return false;
      }
    }

    async function queryWebUsbStatus() {
      const meta = LANG_META[state.lang];
      const bytes = stringToBytes(meta.statusWire);
      const sent = await sendWebUsbRaw(bytes, `Status Query ${meta.statusDisplay}`);
      if (!sent) return;

      const dev = state.usb.device;
      const active = state.usb.interfaces[state.usb.activeInterfaceIndex];
      if (!active || active.bulkIn === null) {
        log('WARN', 'Status query sent, but this interface has no Bulk IN endpoint to read a reply.');
        return;
      }

      try {
        log('INFO', `Listening on WebUSB Bulk IN EP${active.bulkIn} (2000 ms timeout)...`);
        const timeout = new Promise((_, reject) => setTimeout(() => reject(new Error('Read timeout (2000 ms) — printer may be in non-matching command language')), 2000));
        const res = await Promise.race([dev.transferIn(active.bulkIn, 1024), timeout]);
        if (res && res.data && res.data.byteLength > 0) {
          const decoded = new TextDecoder().decode(res.data);
          log('RX', `WebUSB reply (${res.data.byteLength} bytes): ${wireStringToDisplay(decoded).trim()}`);
        } else {
          log('INFO', `WebUSB Bulk IN returned 0 bytes (status=${res ? res.status : 'unknown'}).`);
        }
      } catch (err) {
        log('WARN', `WebUSB Bulk IN: ${err.message || err}`);
      }
    }

    /* ---- Transport 3: Direct Raw Web Serial ---- */
    function setSerialBadge(text, variant) {
      el.serialStatusBadge.textContent = text;
      el.serialStatusBadge.className = `badge badge-${variant}`;
    }

    function showSerialError(title, htmlBody) {
      el.serialErrorCallout.innerHTML = `<strong>${escapeXml(title)}</strong><div>${htmlBody}</div>`;
      el.serialErrorCallout.classList.remove('hidden');
    }

    function hideSerialError() {
      el.serialErrorCallout.classList.add('hidden');
      el.serialErrorCallout.innerHTML = '';
    }

    async function startSerialReadLoop() {
      const port = state.serial.port;
      if (!port || !port.readable) return;
      state.serial.keepReading = true;
      const decoder = new TextDecoder();

      while (port.readable && state.serial.keepReading) {
        const reader = port.readable.getReader();
        state.serial.reader = reader;
        try {
          while (true) {
            const { value, done } = await reader.read();
            if (done) break;
            if (value && value.length > 0) {
              const text = decoder.decode(value, { stream: true });
              log('RX', `Serial (${value.length} B): ${wireStringToDisplay(text).trim()}`);
            }
          }
        } catch (err) {
          if (state.serial.keepReading) {
            log('WARN', `Serial reader stopped: ${err.message || err}`);
          }
        } finally {
          try {
            reader.releaseLock();
          } catch (_) {}
          state.serial.reader = null;
        }
      }
    }

    async function connectWebSerial() {
      hideSerialError();
      if (!('serial' in navigator)) {
        showSerialError('Web Serial Not Supported', 'navigator.serial is unavailable in this browser. Use desktop Chrome or Edge over HTTPS.');
        log('ERR', 'Web Serial requested but navigator.serial is unavailable.');
        return;
      }

      let selectedInfo = {};
      try {
        const baudRate = Number(el.serialBaud.value) || 9600;
        log('INFO', `Opening Web Serial port picker (${baudRate} baud, 8N1)...`);
        const port = await navigator.serial.requestPort();

        // Log hardware VID/PID before open() so failed opens still reveal which port was picked
        selectedInfo = typeof port.getInfo === 'function' ? (port.getInfo() || {}) : {};
        const vid = selectedInfo.usbVendorId !== undefined ? formatHex16(selectedInfo.usbVendorId) : 'None (Bluetooth / Native OS port)';
        const pid = selectedInfo.usbProductId !== undefined ? formatHex16(selectedInfo.usbProductId) : '—';
        log('INFO', `Selected serial port: VID=${vid}, PID=${pid}`);

        // Close any previously connected port cleanly
        if (state.serial.port && state.serial.port !== port) {
          await disconnectWebSerial();
        }

        // Open port (skip if this exact port handle is already open)
        if (!port.readable && !port.writable) {
          try {
            await port.open({
              baudRate,
              dataBits: 8,
              stopBits: 1,
              parity: 'none',
              flowControl: 'none'
            });
          } catch (openErr) {
            // Some Virtual COM / Bluetooth drivers reject explicit framing/flowControl fields; retry minimal
            if (openErr && (openErr.name === 'TypeError' || openErr.name === 'NotSupportedError')) {
              log('WARN', `Retrying port.open() with minimal { baudRate: ${baudRate} }...`);
              await port.open({ baudRate });
            } else {
              throw openErr;
            }
          }
        }

        // Gently assert DTR/RTS (required by many RS-232 / USB-VCOM thermal printers)
        if (typeof port.setSignals === 'function') {
          try {
            await port.setSignals({ dataTerminalReady: true, requestToSend: true });
          } catch (_) {
            // Not all adapters support hardware control signals
          }
        }

        state.serial.port = port;
        const vidShort = selectedInfo.usbVendorId !== undefined ? formatHex16(selectedInfo.usbVendorId) : 'RS-232 / Native';
        state.serial.summary = { baudRate, vid: vidShort, pid };

        el.serialDeviceKv.innerHTML = [
          ['Port Config', `${baudRate} baud · 8N1`],
          ['USB VID / PID', `${vidShort} / ${pid}`]
        ].map(([k, v]) => `
          <div class="kv-item">
            <span class="kv-k">${escapeXml(k)}</span>
            <span class="kv-v mono">${escapeXml(v)}</span>
          </div>
        `).join('');
        el.serialDevicePanel.classList.remove('hidden');

        setSerialBadge(`Connected · ${baudRate}`, 'green');
        el.btnSerialDisconnect.disabled = false;
        el.btnSerialSend.disabled = false;
        el.btnSerialQuery.disabled = false;
        el.serialBaud.disabled = true;

        log('OK', `Web Serial port opened (${baudRate} 8N1, VID=${vidShort}, PID=${pid}). Listening for printer RX...`);
        startSerialReadLoop();
      } catch (err) {
        const name = err && err.name ? err.name : 'Error';
        const msg = err && err.message ? err.message : String(err);
        if (name === 'NotFoundError') {
          log('INFO', 'Web Serial picker cancelled.');
        } else {
          log('ERR', `Web Serial connect error: ${name}: ${msg}`);
          const isNativeOrBt = selectedInfo.usbVendorId === undefined;
          let hint = `<p>${escapeXml(msg)}</p>`;
          if (name === 'NetworkError' || /failed to open/i.test(msg)) {
            hint += isNativeOrBt
              ? `<p style="margin-top:6px;"><strong>No USB VID/PID detected on the chosen port.</strong> On macOS/Windows, standard USB-connected Honeywell PD45 printers enumerate as a <em>USB Printer</em>, not a serial port—so Chrome may only list Bluetooth or internal ports (like <code>Bluetooth-Incoming-Port</code>) which fail to open.</p>
                 <ul style="margin:6px 0 0 18px;">
                   <li>For standard USB cable: try <strong>OS Driver Print</strong> (left) or <strong>Direct Raw WebUSB</strong> (above).</li>
                   <li>For Web Serial: use an RS-232 USB-to-Serial cable, or switch the PD45 to <em>USB Virtual COM</em> in printer settings.</li>
                 </ul>`
              : `<p style="margin-top:6px;"><strong>Port is busy or locked by the OS</strong> (USB VID ${escapeXml(formatHex16(selectedInfo.usbVendorId))}).</p>
                 <ul style="margin:6px 0 0 18px;">
                   <li>Close any other app/tab using this COM/TTY port (Honeywell PrintSet, InterDriver, Windows Print Spooler, PuTTY, or another browser tab).</li>
                   <li>Try unplugging &amp; re-plugging the USB cable, or test <strong>OS Driver Print</strong> instead.</li>
                 </ul>`;
          } else if (name === 'InvalidStateError') {
            hint += `<p style="margin-top:6px;">This port is already open in another tab or session. Close the other tab or disconnect first, then retry.</p>`;
          }
          showSerialError(`Web Serial Error (${name})`, hint);
        }
      }
    }

    async function disconnectWebSerial() {
      state.serial.keepReading = false;
      try {
        if (state.serial.reader) {
          await state.serial.reader.cancel();
        }
      } catch (_) {}
      try {
        if (state.serial.port) {
          await state.serial.port.close();
        }
      } catch (err) {
        log('WARN', `Serial close warning: ${err.message || err}`);
      }
      state.serial.port = null;
      state.serial.reader = null;
      el.serialDevicePanel.classList.add('hidden');
      el.btnSerialDisconnect.disabled = true;
      el.btnSerialSend.disabled = true;
      el.btnSerialQuery.disabled = true;
      el.serialBaud.disabled = false;
      setSerialBadge('Disconnected', 'neutral');
      log('INFO', 'Web Serial port disconnected.');
    }

    async function sendWebSerialBytes(bytes, description) {
      const port = state.serial.port;
      if (!port || !port.writable) {
        log('WARN', 'Cannot send over Web Serial: port not connected.');
        return;
      }
      const writer = port.writable.getWriter();
      try {
        const t0 = performance.now();
        await writer.write(bytes);
        const dt = (performance.now() - t0).toFixed(1);
        log('TX', `Web Serial (${description}): wrote ${bytes.length} bytes (${dt} ms)`);
      } catch (err) {
        log('ERR', `Web Serial write failed: ${err.message || err}`);
      } finally {
        writer.releaseLock();
      }
    }

    /* ---- Transport 4: HTTP Local Bridge / Endpoint Tester ---- */
    async function testHttpBridgePost(statusQueryOnly) {
      const urlStr = (el.bridgeUrl.value || '').trim();
      const contentType = el.bridgeContentType.value || 'text/plain';
      const targetHost = (el.lanIp.value || '172.20.5.74').trim();
      const targetPort = String(Number(el.lanPort.value) || 5130);
      if (!urlStr) return;

      let parsedUrl;
      try {
        parsedUrl = new URL(urlStr);
      } catch (_) {
        el.bridgeResultCallout.className = 'callout callout-err mt-sm';
        el.bridgeResultCallout.innerHTML = '<strong>Invalid URL</strong><div>Enter a full URL such as <code>http://127.0.0.1:8787/print</code>.</div>';
        return;
      }

      const meta = LANG_META[state.lang];
      const bytes = statusQueryOnly
        ? stringToBytes(meta.statusWire)
        : getPayloadWireBytes(el.rawPayloadEditor.value, state.lang).bytes;
      const isPageHttps = window.location.protocol === 'https:';
      const isTargetHttp = parsedUrl.protocol === 'http:';
      const isLoopback = ['localhost', '127.0.0.1', '[::1]'].includes(parsedUrl.hostname);
      const isRawSocketPort = parsedUrl.port === '9100' || parsedUrl.port === '5130';

      log(
        'TX',
        `HTTP Bridge POST → ${urlStr} (target tcp://${targetHost}:${targetPort}, ${bytes.length} B${statusQueryOnly ? `, status ${meta.statusDisplay}` : ''})`
      );
      el.btnBridgePost.disabled = true;
      if (el.btnBridgeQuery) el.btnBridgeQuery.disabled = true;
      const t0 = performance.now();

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 8000);

      try {
        const headers = {
          'Content-Type': contentType,
          'X-Printer-Host': targetHost,
          'X-Printer-Port': targetPort
        };
        if (statusQueryOnly) headers['X-Expect-Reply'] = '1';

        const res = await fetch(urlStr, {
          method: 'POST',
          headers,
          body: bytes,
          signal: controller.signal
        });
        clearTimeout(timer);
        const dt = Math.round(performance.now() - t0);
        const bodyText = await res.text().catch(() => '');
        let parsedJson = null;
        try {
          parsedJson = JSON.parse(bodyText);
        } catch (_) {}

        if (res.ok) {
          const replyText = parsedJson && parsedJson.reply ? wireStringToDisplay(parsedJson.reply).trim() : '';
          const targetLabel = parsedJson && parsedJson.target ? parsedJson.target : `${targetHost}:${targetPort}`;
          const preview = replyText
            ? ` · Printer reply: "${replyText.slice(0, 140)}"`
            : (bodyText && !parsedJson ? ` — Response: "${bodyText.slice(0, 120)}"` : '');
          el.bridgeResultCallout.className = 'callout callout-ok mt-sm';
          el.bridgeResultCallout.innerHTML = `<strong>HTTP ${res.status} OK (${dt} ms) → ${escapeXml(targetLabel)}</strong><div>Sent ${bytes.length} raw bytes${escapeXml(preview)}.</div>`;
          log('OK', `Bridge → ${targetLabel} (${dt} ms): sent ${bytes.length} B${preview}`);
          if (replyText) log('RX', `Printer reply (${targetLabel}): ${replyText}`);
        } else {
          const errDetail = parsedJson && parsedJson.error ? parsedJson.error : bodyText.slice(0, 160);
          el.bridgeResultCallout.className = 'callout callout-warn mt-sm';
          el.bridgeResultCallout.innerHTML = `<strong>HTTP ${res.status} ${escapeXml(res.statusText)} (${dt} ms)</strong><div>${escapeXml(errDetail || 'Endpoint responded with an error.')}</div>`;
          log('WARN', `HTTP Bridge returned ${res.status} in ${dt} ms: ${errDetail}`);
        }
      } catch (err) {
        clearTimeout(timer);
        const dt = Math.round(performance.now() - t0);
        const errMsg = err && err.name === 'AbortError' ? 'Request timed out after 8000 ms' : (err.message || String(err));

        const reasons = [];
        if (isPageHttps && isTargetHttp && !isLoopback) {
          reasons.push('<strong>HTTPS Mixed Content Block:</strong> This page is loaded over <code>https://</code>, so browsers block direct <code>http://</code> requests to LAN IPs like <code>' + escapeXml(parsedUrl.hostname) + '</code>. Point the URL at <code>http://127.0.0.1:8787/print</code> and run <code>node pd45-bridge.js</code> locally.');
        }
        if (isPageHttps && isTargetHttp && isLoopback) {
          reasons.push('<strong>Local bridge not running yet:</strong> Download <code>pd45-bridge.js</code> below and start it with <code>node pd45-bridge.js</code> on this workstation — it listens on <code>http://127.0.0.1:8787/print</code> with CORS + Private Network Access enabled and forwards raw TCP straight to <code>' + escapeXml(targetHost) + ':' + escapeXml(targetPort) + '</code>.');
        }
        if (isRawSocketPort && !isLoopback) {
          reasons.push('<strong>Raw TCP Port ' + escapeXml(parsedUrl.port) + ' is not HTTP:</strong> An RS-232-to-Ethernet gateway or PD45 raw socket expects raw bytes without HTTP headers. Use <code>pd45-bridge.js</code> or run the <code>nc</code> / PowerShell command above.');
        }
        if (reasons.length === 0) {
          reasons.push('Endpoint unreachable, refused connection, or blocked by missing CORS headers.');
        }

        el.bridgeResultCallout.className = 'callout callout-err mt-sm';
        el.bridgeResultCallout.innerHTML = `<strong>POST Failed (${dt} ms): ${escapeXml(errMsg)}</strong><ul>${reasons.map((r) => `<li>${r}</li>`).join('')}</ul>`;
        log('ERR', `HTTP Bridge POST failed (${dt} ms): ${errMsg}`);
      } finally {
        el.btnBridgePost.disabled = false;
        if (el.btnBridgeQuery) el.btnBridgeQuery.disabled = false;
      }
    }

    /* ---- Scorecard & Markdown Report Export ---- */
    function renderScorecard() {
      el.scorecardList.innerHTML = SCORECARD_ITEMS.map((item) => {
        const cur = state.scorecard[item.id] || 'untested';
        return `
          <div class="score-row" data-score-id="${item.id}">
            <span class="score-name">${escapeXml(item.label)}</span>
            <div class="score-pills" role="group" aria-label="${escapeXml(item.label)} result">
              <button type="button" class="score-pill ${cur === 'untested' ? 'active' : ''}" data-state="untested">Untested</button>
              <button type="button" class="score-pill ${cur === 'pass' ? 'active' : ''}" data-state="pass">Pass</button>
              <button type="button" class="score-pill ${cur === 'fail' ? 'active' : ''}" data-state="fail">Fail</button>
            </div>
          </div>
        `;
      }).join('');
      el.hardwareNotes.value = state.notes;
    }

    function exportMarkdownReport() {
      const now = new Date();
      const iso = now.toISOString();
      const cfg = getConfigSnapshot();
      const dpm = getDotsPerMm(cfg.dpi);
      const pad = (n) => String(n).padStart(2, '0');
      const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}`;

      const md = [
        '# Honeywell PD45 Web Printing Test Report',
        '',
        `- **Generated:** ${iso}`,
        `- **Page URL:** ${window.location.href}`,
        `- **User Agent:** \`${navigator.userAgent}\``,
        `- **Label Config:** ${cfg.preset} · ${cfg.widthMm}×${cfg.heightMm} mm · ${cfg.dpi} dpi (${Math.round(cfg.widthMm * dpm)}×${Math.round(cfg.heightMm * dpm)} dots) · Language: ${LANG_META[state.lang].name}`,
        '',
        '## Browser Capability Diagnostics',
        '',
        '| Capability | Status | Details |',
        '|---|---|---|',
        ...state.diagnostics.map((d) => `| ${d.name} | ${d.label} | ${d.note} |`),
        '',
        '## Field Test Scorecard',
        '',
        '| Transport / Language | Result |',
        '|---|---|',
        ...SCORECARD_ITEMS.map((item) => `| ${item.label} | **${(state.scorecard[item.id] || 'untested').toUpperCase()}** |`),
        '',
        '## Hardware & Environment Notes',
        '',
        state.notes.trim() ? state.notes.trim() : '_No notes recorded._',
        ''
      ];

      if (state.usb.summary) {
        md.push(
          '## Last Detected WebUSB Device',
          '',
          `- **Product:** ${state.usb.summary.product}`,
          `- **Manufacturer:** ${state.usb.summary.manufacturer}`,
          `- **VID / PID:** \`${state.usb.summary.vid}\` / \`${state.usb.summary.pid}\``,
          `- **Serial:** \`${state.usb.summary.serial}\``,
          `- **Endpoints:** \`${state.usb.summary.endpoints}\``,
          ''
        );
      }

      if (state.serial.summary) {
        md.push(
          '## Last Detected Web Serial Port',
          '',
          `- **Baud:** ${state.serial.summary.baudRate} (8N1)`,
          `- **USB VID / PID:** \`${state.serial.summary.vid}\` / \`${state.serial.summary.pid}\``,
          ''
        );
      }

      md.push(
        '## Diagnostic Log',
        '',
        '```text',
        ...state.logs.map((l) => `[${l.ts}] [${l.level}] ${l.message}`),
        '```',
        ''
      );

      downloadBlob(new Blob([md.join('\n')], { type: 'text/markdown;charset=utf-8' }), `pd45-web-print-report-${stamp}.md`);
      log('OK', `Exported Markdown test report: pd45-web-print-report-${stamp}.md`);
    }

    function downloadBlob(blob, filename) {
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }

    async function copyText(text, label) {
      try {
        await navigator.clipboard.writeText(text);
        log('OK', `Copied ${label} to clipboard (${text.length} chars).`);
      } catch (err) {
        log('WARN', `Clipboard API unavailable (${err.message || err}); select and copy manually.`);
      }
    }

    /* ---- Event Bindings ---- */
    el.btnRerunDiag.addEventListener('click', runDiagnostics);

    // Preset buttons
    document.querySelectorAll('.preset-btn').forEach((btn) => {
      btn.addEventListener('click', () => applyPreset(btn.dataset.preset));
    });

    // DPI segmented toggle
    document.querySelectorAll('.seg-btn[data-dpi]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const dpi = Number(btn.dataset.dpi);
        if (dpi !== 203 && dpi !== 300) return;
        state.dpi = dpi;
        document.querySelectorAll('.seg-btn[data-dpi]').forEach((b) => b.classList.toggle('active', Number(b.dataset.dpi) === dpi));
        if (state.preset === 'calibration') {
          state.barcode = `PD45-CAL-${dpi}`;
          state.tanker = `${dpi} DPI`;
          el.fieldBarcode.value = state.barcode;
          el.fieldTanker.value = state.tanker;
        }
        state.payloadEdited = false;
        updatePreviewAndCommands();
        log('INFO', `Printhead DPI switched to ${dpi} dpi (${getDotsPerMm(dpi)} dots/mm).`);
      });
    });

    // Dimension preset chips
    document.querySelectorAll('.chip[data-size]').forEach((chip) => {
      chip.addEventListener('click', () => {
        const [w, h] = chip.dataset.size.split('x').map(Number);
        state.widthMm = w;
        state.heightMm = h;
        el.inputWidth.value = w;
        el.inputHeight.value = h;
        state.payloadEdited = false;
        updateSizeChips();
        updatePreviewAndCommands();
      });
    });

    // Numeric hardware inputs
    const bindNum = (inputEl, key, min, max) => {
      inputEl.addEventListener('input', () => {
        const v = Number(inputEl.value);
        if (!Number.isFinite(v)) return;
        state[key] = Math.max(min, Math.min(max, v));
        state.payloadEdited = false;
        if (key === 'widthMm' || key === 'heightMm') updateSizeChips();
        updatePreviewAndCommands();
      });
    };
    bindNum(el.inputWidth, 'widthMm', 20, 120);
    bindNum(el.inputHeight, 'heightMm', 15, 300);
    bindNum(el.inputCopies, 'copies', 1, 20);
    bindNum(el.inputDarkness, 'darkness', 0, 30);
    bindNum(el.inputSpeed, 'speed', 2, 10);

    // Label text inputs
    const bindText = (inputEl, key) => {
      inputEl.addEventListener('input', () => {
        state[key] = inputEl.value;
        state.payloadEdited = false;
        updatePreviewAndCommands();
      });
    };
    bindText(el.fieldBarcode, 'barcode');
    bindText(el.fieldTitle, 'title');
    bindText(el.fieldTicket, 'ticket');
    bindText(el.fieldTanker, 'tanker');
    bindText(el.fieldMilkType, 'milkType');
    bindText(el.fieldRoute, 'route');
    bindText(el.fieldHaulier, 'haulier');
    bindText(el.fieldTimestamp, 'timestamp');
    bindText(el.fieldExtra, 'extra');

    el.btnRefreshTime.addEventListener('click', () => {
      state.timestamp = formatNowTimestamp();
      el.fieldTimestamp.value = state.timestamp;
      state.payloadEdited = false;
      updatePreviewAndCommands();
    });

    // Driver Print buttons
    el.btnDriverPrint.addEventListener('click', () => triggerBrowserPrint(false));
    el.btnDriverPrint2.addEventListener('click', () => triggerBrowserPrint(false));
    el.btnCalibrationPrint.addEventListener('click', () => triggerBrowserPrint(true));
    el.btnCalibrationPrint2.addEventListener('click', () => triggerBrowserPrint(true));

    // WebUSB events
    el.btnUsbConnectFiltered.addEventListener('click', () => connectWebUsb(true));
    el.btnUsbConnectAny.addEventListener('click', () => connectWebUsb(false));
    el.btnUsbDisconnect.addEventListener('click', () => disconnectWebUsb(false));
    el.usbInterfaceSelect.addEventListener('change', () => {
      const idx = Number(el.usbInterfaceSelect.value);
      claimUsbInterfaceByIndex(idx);
    });
    el.btnUsbSend.addEventListener('click', () => {
      const { bytes } = getPayloadWireBytes(el.rawPayloadEditor.value, state.lang);
      sendWebUsbRaw(bytes, `${LANG_META[state.lang].name} Label`);
    });
    el.btnUsbQuery.addEventListener('click', queryWebUsbStatus);

    if ('usb' in navigator && typeof navigator.usb.addEventListener === 'function') {
      navigator.usb.addEventListener('disconnect', (evt) => {
        if (state.usb.device && evt.device === state.usb.device) {
          log('WARN', 'USB printer physically disconnected.');
          disconnectWebUsb(true);
        }
      });
    }

    // Web Serial events
    el.btnSerialConnect.addEventListener('click', connectWebSerial);
    el.btnSerialDisconnect.addEventListener('click', disconnectWebSerial);
    el.btnSerialSend.addEventListener('click', () => {
      const { bytes } = getPayloadWireBytes(el.rawPayloadEditor.value, state.lang);
      sendWebSerialBytes(bytes, `${LANG_META[state.lang].name} Label`);
    });
    el.btnSerialQuery.addEventListener('click', () => {
      const meta = LANG_META[state.lang];
      sendWebSerialBytes(stringToBytes(meta.statusWire), `Status Query ${meta.statusDisplay}`);
    });

    // Language switcher tabs
    document.querySelectorAll('.seg-btn[data-lang]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const lang = btn.dataset.lang;
        if (!LANG_META[lang]) return;
        state.lang = lang;
        state.payloadEdited = false;
        document.querySelectorAll('.seg-btn[data-lang]').forEach((b) => {
          const active = b.dataset.lang === lang;
          b.classList.toggle('active', active);
          b.setAttribute('aria-selected', String(active));
        });
        updatePreviewAndCommands();
        log('INFO', `Switched raw command language to ${LANG_META[lang].name}.`);
      });
    });

    // Raw payload editor
    el.rawPayloadEditor.addEventListener('input', () => {
      state.payloadEdited = true;
      updatePayloadMetrics();
    });

    el.btnResetPayload.addEventListener('click', () => {
      state.payloadEdited = false;
      updatePreviewAndCommands();
      log('INFO', 'Raw command payload reset to generated template.');
    });

    el.btnCopyRaw.addEventListener('click', () => {
      copyText(el.rawPayloadEditor.value, `${LANG_META[state.lang].name} payload`);
    });

    el.btnDownloadRaw.addEventListener('click', () => {
      const meta = LANG_META[state.lang];
      const { bytes } = getPayloadWireBytes(el.rawPayloadEditor.value, state.lang);
      const filename = `pd45-test.${meta.ext}`;
      downloadBlob(new Blob([bytes], { type: 'application/octet-stream' }), filename);
      log('OK', `Downloaded ${filename} (${bytes.length} wire bytes).`);
    });

    // LAN / CUPS CLI helpers
    [el.lanIp, el.lanPort, el.cupsQueue].forEach((input) => {
      input.addEventListener('input', updateCliHelpers);
    });

    document.querySelectorAll('.btn-mini[data-copy-target]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const target = $(btn.dataset.copyTarget);
        if (target) copyText(target.textContent, 'terminal command');
      });
    });

    // HTTP Bridge POST + Status Query
    el.btnBridgePost.addEventListener('click', () => testHttpBridgePost(false));
    if (el.btnBridgeQuery) {
      el.btnBridgeQuery.addEventListener('click', () => testHttpBridgePost(true));
    }

    // Scorecard click delegation
    el.scorecardList.addEventListener('click', (evt) => {
      const pill = evt.target.closest('.score-pill');
      if (!pill) return;
      const row = pill.closest('.score-row');
      if (!row) return;
      const id = row.dataset.scoreId;
      const nextState = pill.dataset.state;
      state.scorecard[id] = nextState;
      persistScorecard();
      renderScorecard();
      log('INFO', `Scorecard updated: ${id} → ${nextState.toUpperCase()}`);
    });

    el.hardwareNotes.addEventListener('input', () => {
      state.notes = el.hardwareNotes.value;
      persistScorecard();
    });

    el.btnResetScorecard.addEventListener('click', () => {
      SCORECARD_ITEMS.forEach((item) => { state.scorecard[item.id] = 'untested'; });
      state.notes = '';
      persistScorecard();
      renderScorecard();
      log('INFO', 'Scorecard and hardware notes reset.');
    });

    el.btnClearLog.addEventListener('click', () => {
      state.logs = [];
      el.consoleLog.innerHTML = '';
      log('INFO', 'Diagnostic console cleared.');
    });

    el.btnExportReport.addEventListener('click', exportMarkdownReport);

    // Initial boot
    syncInputsFromState();
    runDiagnostics();
    renderScorecard();
    updatePreviewAndCommands();
    log('OK', 'Honeywell PD45 Web Printing Test Suite ready.');
  }

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', initBrowserApp);
    } else {
      initBrowserApp();
    }
  }

  /* Export pure functions for automated Node verification */
  const exportedApi = {
    CODE128_PATTERNS,
    CODE128_START_B,
    CODE128_STOP,
    PRESETS,
    LANG_META,
    sanitizeCode128B,
    encodeCode128B,
    renderCode128BSvg,
    getDotsPerMm,
    tokensToWireString,
    wireStringToDisplay,
    getPayloadWireBytes,
    buildZplCommand,
    buildDpCommand,
    buildIplCommand,
    buildDplCommand,
    buildCommand
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = exportedApi;
  } else {
    root.PD45TestSuite = exportedApi;
  }
})(typeof window !== 'undefined' ? window : globalThis);
