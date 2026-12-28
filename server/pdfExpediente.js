/**
 * Generador Oficial de Expediente Estudiantil en PDF (A4 Vectorial · PDF 1.4)
 * Unidad Educativa Fiscal "Portoviejo" (AMIE 13H00288) · Normativa MINEDEC Ecuador
 * Cero dependencias pesadas: usa únicamente node:zlib + pngjs + qrcode.
 * Soporta escudo oficial subido (PNG con transparencia o JPEG), emblema MINEDEC,
 * código QR de verificación, tablas paginadas, Regla del 10 % y cuadro oficial de firmas.
 */

const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const { PNG } = require('pngjs');
const QRCode = require('qrcode');

const PAGE_W = 595.28; // A4 portrait width (pt)
const PAGE_H = 841.89; // A4 portrait height (pt)
const MARGIN_L = 36;
const MARGIN_R = 36;
const CONTENT_W = PAGE_W - MARGIN_L - MARGIN_R; // 523.28 pt
const FOOTER_LIMIT_Y = PAGE_H - 48;

const CP1252_MAP = {
  0x20ac: 0x80,
  0x201a: 0x82,
  0x0192: 0x83,
  0x201e: 0x84,
  0x2026: 0x85,
  0x2020: 0x86,
  0x2021: 0x87,
  0x02c6: 0x88,
  0x2030: 0x89,
  0x0160: 0x8a,
  0x2039: 0x8b,
  0x0152: 0x8c,
  0x017d: 0x8e,
  0x2018: 0x91,
  0x2019: 0x92,
  0x201c: 0x93,
  0x201d: 0x94,
  0x2022: 0x95,
  0x2013: 0x96,
  0x2014: 0x97,
  0x02dc: 0x98,
  0x2122: 0x99,
  0x0161: 0x9a,
  0x203a: 0x9b,
  0x0153: 0x9c,
  0x017e: 0x9e,
  0x0178: 0x9f,
};

function sanitizeText(raw) {
  return String(raw ?? '')
    .replace(/\r?\n+/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/≥/g, '>=')
    .replace(/≤/g, '<=')
    .replace(/→/g, '->')
    .replace(/↔/g, '<->')
    .trim();
}

function encodeWinAnsi(str) {
  const clean = sanitizeText(str);
  let out = '';
  for (let i = 0; i < clean.length; i++) {
    const code = clean.charCodeAt(i);
    let b = null;
    if (code >= 0x20 && code <= 0x7e) {
      b = code;
    } else if (code >= 0xa0 && code <= 0xff) {
      b = code;
    } else if (CP1252_MAP[code] !== undefined) {
      b = CP1252_MAP[code];
    } else {
      b = 0x20;
    }
    if (b === 0x28 || b === 0x29 || b === 0x5c) {
      out += '\\' + String.fromCharCode(b);
    } else if (b < 0x20 || b > 0x7e) {
      out += '\\' + b.toString(8).padStart(3, '0');
    } else {
      out += String.fromCharCode(b);
    }
  }
  return out;
}

function charWidthFactor(ch, bold) {
  if (ch === ' ') return 0.28;
  if ("ilI.,:;!'|·".includes(ch)) return 0.28;
  if ('fjrt()[]-–'.includes(ch)) return 0.35;
  if ('mwMW@%—'.includes(ch)) return bold ? 0.84 : 0.80;
  if (ch >= 'A' && ch <= 'Z') return bold ? 0.72 : 0.68;
  if ('ÁÉÍÓÚÑÜ'.includes(ch)) return bold ? 0.72 : 0.68;
  if (ch >= '0' && ch <= '9') return 0.56;
  return bold ? 0.57 : 0.53;
}

function measureText(text, fontSize, bold = false) {
  const s = sanitizeText(text);
  let total = 0;
  for (let i = 0; i < s.length; i++) {
    total += charWidthFactor(s[i], bold);
  }
  return total * fontSize * 1.03;
}

function wrapText(text, maxWidth, fontSize, bold = false, maxLines = 12) {
  const clean = sanitizeText(text);
  if (!clean) return ['—'];
  const words = clean.split(' ');
  const lines = [];
  let current = '';

  const pushCurrent = () => {
    if (current) {
      lines.push(current);
      current = '';
    }
  };

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (measureText(candidate, fontSize, bold) <= maxWidth) {
      current = candidate;
    } else {
      if (current) pushCurrent();
      if (measureText(word, fontSize, bold) <= maxWidth) {
        current = word;
      } else {
        // Partir palabra muy larga (ej. correo o código)
        let part = '';
        for (const ch of word) {
          if (measureText(part + ch, fontSize, bold) > maxWidth && part) {
            lines.push(part);
            part = ch;
          } else {
            part += ch;
          }
        }
        current = part;
      }
    }
    if (lines.length >= maxLines) break;
  }
  pushCurrent();

  if (lines.length > maxLines) {
    const trimmed = lines.slice(0, maxLines);
    const last = trimmed[maxLines - 1];
    trimmed[maxLines - 1] = last.length > 3 ? `${last.slice(0, -3)}...` : last;
    return trimmed;
  }
  return lines.length ? lines : ['—'];
}

function hexToRgb(hex) {
  const h = hex.replace('#', '');
  const r = parseInt(h.slice(0, 2), 16) / 255;
  const g = parseInt(h.slice(2, 4), 16) / 255;
  const b = parseInt(h.slice(4, 6), 16) / 255;
  return `${r.toFixed(3)} ${g.toFixed(3)} ${b.toFixed(3)}`;
}

function parseJpegInfo(buf) {
  if (!buf || buf.length < 4 || buf[0] !== 0xff || buf[1] !== 0xd8) return null;
  let offset = 2;
  while (offset + 4 < buf.length) {
    if (buf[offset] !== 0xff) {
      offset += 1;
      continue;
    }
    const marker = buf[offset + 1];
    if (marker === 0xd9 || marker === 0xda) break;
    const len = buf.readUInt16BE(offset + 2);
    if (
      (marker >= 0xc0 && marker <= 0xc3) ||
      (marker >= 0xc5 && marker <= 0xc7) ||
      (marker >= 0xc9 && marker <= 0xcb) ||
      (marker >= 0xcd && marker <= 0xcf)
    ) {
      const height = buf.readUInt16BE(offset + 5);
      const width = buf.readUInt16BE(offset + 7);
      const components = buf[offset + 9];
      return { type: 'jpeg', width, height, components, data: buf };
    }
    offset += 2 + len;
  }
  return null;
}

function decodeImageBuffer(buf, mimeHint = '') {
  if (!buf || buf.length < 8) return null;
  // Detectar PNG por firma mágica
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
    try {
      const png = PNG.sync.read(buf);
      const { width, height, data } = png;
      const pxCount = width * height;
      const rgb = Buffer.alloc(pxCount * 3);
      const alpha = Buffer.alloc(pxCount);
      let hasAlpha = false;
      for (let i = 0; i < pxCount; i++) {
        const idx4 = i * 4;
        const idx3 = i * 3;
        rgb[idx3] = data[idx4];
        rgb[idx3 + 1] = data[idx4 + 1];
        rgb[idx3 + 2] = data[idx4 + 2];
        const a = data[idx4 + 3];
        alpha[i] = a;
        if (a < 255) hasAlpha = true;
      }
      return {
        type: 'png',
        width,
        height,
        rgbCompressed: zlib.deflateSync(rgb),
        alphaCompressed: hasAlpha ? zlib.deflateSync(alpha) : null,
      };
    } catch {
      return null;
    }
  }
  // Detectar JPEG por firma mágica
  if (buf[0] === 0xff && buf[1] === 0xd8) {
    return parseJpegInfo(buf);
  }
  if (mimeHint.includes('jpeg') || mimeHint.includes('jpg')) {
    return parseJpegInfo(buf);
  }
  return null;
}

function decodeShieldDataUrl(dataUrl) {
  if (dataUrl && typeof dataUrl === 'string' && dataUrl.startsWith('data:image/')) {
    const match = dataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
    if (match) {
      const mime = match[1].toLowerCase();
      if (!mime.includes('svg')) {
        try {
          const decoded = decodeImageBuffer(Buffer.from(match[2], 'base64'), mime);
          if (decoded) return decoded;
        } catch {}
      }
    }
  }
  // Respaldo: escudo PNG oficial base incluido en client/public/icons/icon-192.png
  const fallbackPaths = [
    path.join(__dirname, '..', 'client', 'public', 'icons', 'icon-192.png'),
    path.join(__dirname, '..', 'client', 'dist', 'icons', 'icon-192.png'),
  ];
  for (const p of fallbackPaths) {
    if (fs.existsSync(p)) {
      const decoded = decodeImageBuffer(fs.readFileSync(p), 'image/png');
      if (decoded) return decoded;
    }
  }
  return null;
}

function formatFechaEC(fecha) {
  if (!fecha) return '—';
  const clean = String(fecha).slice(0, 10);
  const parts = clean.split('-');
  if (parts.length !== 3) return String(fecha);
  const meses = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  const m = Number(parts[1]) - 1;
  return `${parts[2]} ${meses[m] || parts[1]} ${parts[0]}`;
}

function formatFechaLargaEC(dateObj = new Date()) {
  const meses = [
    'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
    'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre',
  ];
  const ec = new Date(dateObj.getTime() - 5 * 60 * 60 * 1000);
  const d = String(ec.getUTCDate()).padStart(2, '0');
  const m = meses[ec.getUTCMonth()];
  const y = ec.getUTCFullYear();
  const hh = String(ec.getUTCHours()).padStart(2, '0');
  const mm = String(ec.getUTCMinutes()).padStart(2, '0');
  return { fechaLarga: `${d} de ${m} de ${y}`, fechaHora: `${d}/${String(ec.getUTCMonth() + 1).padStart(2, '0')}/${y} ${hh}:${mm} (EC)` };
}

const MOTIVO_JUST_MAP = {
  MEDICO: 'Salud / Certificado Médico',
  CALAMIDAD_DOMESTICA: 'Calamidad Doméstica',
  FUERZA_MAYOR: 'Fuerza Mayor',
  CITACION_OFICIAL: 'Citación Oficial',
  REPRESENTACION_INSTITUCIONAL: 'Representación Institucional',
  OTRO: 'Otro Motivo Documentado',
};

const MOTIVO_ACTA_MAP = {
  ATRASOS_REITERADOS: 'Reincidencia en Atrasos',
  FALTAS_INJUSTIFICADAS: 'Faltas Injustificadas Reiteradas',
  FUGA: 'Fuga / Abandono (Art. 172)',
  RIESGO_10_PORCIENTO: 'Riesgo Límite del 10 %',
  CONVIVENCIA: 'Convivencia Escolar',
};

const MOTIVO_DECE_MAP = {
  INASISTENCIA_RECURRENTE_ART171: 'Inasistencia Recurrente (Art. 171)',
  RIESGO_REPROBACION_10PCT: 'Riesgo de Reprobación 10 %',
  FUGAS_REITERADAS: 'Fugas Reiteradas / Abandono',
  ATRASOS_CRONICOS: 'Atrasos Crónicos',
  ALERTA_VULNERABILIDAD: 'Alerta de Vulnerabilidad',
};

const ESTADO_10_LABELS = {
  NORMAL: { label: 'Normal (< 5%)', bg: '#ECFDF5', text: '#047857', border: '#A7F3D0' },
  ALERTA_PREVENTIVA: { label: 'Alerta Preventiva', bg: '#FFFBEB', text: '#B45309', border: '#FDE68A' },
  RIESGO_CRITICO: { label: 'Riesgo Crítico', bg: '#FFF7ED', text: '#C2410C', border: '#FDBA74' },
  REPROBACION_10PCT: { label: 'Excede 10 % (Riesgo)', bg: '#FFF1F2', text: '#BE123C', border: '#FDA4AF' },
};

class PdfDocumentBuilder {
  constructor(meta) {
    this.meta = meta;
    this.pages = [];
    this.images = new Map(); // name -> decoded image
    this.y = 0;
    this.startPage(true);
  }

  registerImage(name, imgObj) {
    if (imgObj) this.images.set(name, imgObj);
  }

  get current() {
    return this.pages[this.pages.length - 1];
  }

  py(y) {
    return (PAGE_H - y).toFixed(2);
  }

  cmd(line) {
    this.current.push(line);
  }

  fillRect(x, y, w, h, hex) {
    this.cmd(`q ${hexToRgb(hex)} rg ${x.toFixed(2)} ${(PAGE_H - y - h).toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re f Q`);
  }

  strokeRect(x, y, w, h, hex, lineWidth = 0.6) {
    this.cmd(`q ${lineWidth.toFixed(2)} w ${hexToRgb(hex)} RG ${x.toFixed(2)} ${(PAGE_H - y - h).toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re S Q`);
  }

  fillAndStrokeRect(x, y, w, h, fillHex, strokeHex, lineWidth = 0.6) {
    this.cmd(
      `q ${lineWidth.toFixed(2)} w ${hexToRgb(fillHex)} rg ${hexToRgb(strokeHex)} RG ${x.toFixed(2)} ${(PAGE_H - y - h).toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re B Q`
    );
  }

  line(x1, y1, x2, y2, hex, lineWidth = 0.6) {
    this.cmd(`q ${lineWidth.toFixed(2)} w ${hexToRgb(hex)} RG ${x1.toFixed(2)} ${this.py(y1)} m ${x2.toFixed(2)} ${this.py(y2)} l S Q`);
  }

  text(str, x, y, { size = 8.5, font = 'F1', color = '#0F172A', align = 'left', maxWidth = null } = {}) {
    const clean = sanitizeText(str);
    if (!clean) return;
    const isBold = font === 'F2';
    let drawX = x;
    if (align !== 'left' && maxWidth !== null) {
      const tw = measureText(clean, size, isBold);
      if (align === 'center') drawX = x + Math.max(0, (maxWidth - tw) / 2);
      else if (align === 'right') drawX = x + Math.max(0, maxWidth - tw);
    }
    const baselineY = PAGE_H - y - size * 0.82;
    this.cmd(`q BT /${font} ${size.toFixed(1)} Tf ${hexToRgb(color)} rg 1 0 0 1 ${drawX.toFixed(2)} ${baselineY.toFixed(2)} Tm (${encodeWinAnsi(clean)}) Tj ET Q`);
  }

  drawImageFit(name, boxX, boxY, boxW, boxH) {
    const img = this.images.get(name);
    if (!img) return;
    const scale = Math.min(boxW / img.width, boxH / img.height);
    const drawW = img.width * scale;
    const drawH = img.height * scale;
    const dx = boxX + (boxW - drawW) / 2;
    const dyTop = boxY + (boxH - drawH) / 2;
    const dyPdf = PAGE_H - dyTop - drawH;
    this.cmd(`q ${drawW.toFixed(2)} 0 0 ${drawH.toFixed(2)} ${dx.toFixed(2)} ${dyPdf.toFixed(2)} cm /${name} Do Q`);
  }

  drawTricolorBar(x, y, w, h = 3.2) {
    this.fillRect(x, y, w * 0.5, h, '#FACC15');
    this.fillRect(x + w * 0.5, y, w * 0.25, h, '#1D4ED8');
    this.fillRect(x + w * 0.75, y, w * 0.25, h, '#DC2626');
  }

  startPage(isFirst = false) {
    this.pages.push([]);
    this.drawTricolorBar(0, 0, PAGE_W, 4);
    if (isFirst) {
      this.y = 18;
    } else {
      // Encabezado compacto en páginas siguientes
      this.fillRect(MARGIN_L, 14, CONTENT_W, 24, '#F1F5F9');
      this.line(MARGIN_L, 38, MARGIN_L + CONTENT_W, 38, '#0F294A', 1.0);
      this.text(
        `${this.meta.institucion.toUpperCase()} · AMIE ${this.meta.amie} · MINEDEC ECUADOR`,
        MARGIN_L + 6,
        18,
        { size: 7.5, font: 'F2', color: '#0F294A' }
      );
      this.text(
        `Expediente: ${this.meta.estudianteNombre} (C.I. ${this.meta.cedula}) · ${this.meta.cursoLabel}`,
        MARGIN_L + 6,
        28,
        { size: 7.2, font: 'F1', color: '#475569' }
      );
      this.text(this.meta.codigoDoc, MARGIN_L, 22, {
        size: 7.5,
        font: 'F2',
        color: '#1D5FA7',
        align: 'right',
        maxWidth: CONTENT_W - 6,
      });
      this.y = 48;
    }
  }

  ensureSpace(neededHeight) {
    if (this.y + neededHeight > FOOTER_LIMIT_Y) {
      this.startPage(false);
      return true;
    }
    return false;
  }

  sectionHeading(number, title, subtitle = '') {
    this.ensureSpace(28);
    this.fillRect(MARGIN_L, this.y, CONTENT_W, 18, '#0F294A');
    this.fillRect(MARGIN_L, this.y, 4, 18, '#FACC15');
    this.text(`${number}. ${title.toUpperCase()}`, MARGIN_L + 10, this.y + 4.8, {
      size: 8.3,
      font: 'F2',
      color: '#FFFFFF',
    });
    if (subtitle) {
      this.text(subtitle, MARGIN_L, this.y + 5.2, {
        size: 7.2,
        font: 'F1',
        color: '#CBD5E1',
        align: 'right',
        maxWidth: CONTENT_W - 8,
      });
    }
    this.y += 22;
  }

  drawTable(columns, rows, { fontSize = 7.2, rowPadY = 3.5, headerBg = '#1E3A5F' } = {}) {
    const drawHeader = () => {
      const hh = 17;
      this.fillRect(MARGIN_L, this.y, CONTENT_W, hh, headerBg);
      let cx = MARGIN_L;
      for (const col of columns) {
        this.text(col.label, cx + 3, this.y + 4.5, {
          size: 7.0,
          font: 'F2',
          color: '#FFFFFF',
          align: col.align || 'left',
          maxWidth: col.width - 6,
        });
        cx += col.width;
      }
      this.y += hh;
    };

    this.ensureSpace(34);
    drawHeader();

    rows.forEach((row, rIdx) => {
      const cellLines = columns.map((col) => {
        const val = typeof col.render === 'function' ? col.render(row) : row[col.key];
        return wrapText(val ?? '—', col.width - 6, fontSize, Boolean(col.bold), col.maxLines || 3);
      });
      const maxLines = Math.max(1, ...cellLines.map((l) => l.length));
      const lineH = fontSize + 2.2;
      const rowH = maxLines * lineH + rowPadY * 2;

      if (this.y + rowH > FOOTER_LIMIT_Y) {
        this.startPage(false);
        drawHeader();
      }

      const bg = row._rowBg || (rIdx % 2 === 1 ? '#F8FAFC' : '#FFFFFF');
      this.fillAndStrokeRect(MARGIN_L, this.y, CONTENT_W, rowH, bg, '#CBD5E1', 0.4);

      let cx = MARGIN_L;
      columns.forEach((col, cIdx) => {
        if (cIdx > 0) {
          this.line(cx, this.y, cx, this.y + rowH, '#E2E8F0', 0.35);
        }
        const lines = cellLines[cIdx];
        const color =
          typeof col.color === 'function' ? col.color(row) : col.color || '#0F172A';
        const font = col.bold ? 'F2' : 'F1';
        lines.forEach((ln, lIdx) => {
          this.text(ln, cx + 3, this.y + rowPadY + lIdx * lineH, {
            size: fontSize,
            font,
            color,
            align: col.align || 'left',
            maxWidth: col.width - 6,
          });
        });
        cx += col.width;
      });
      this.y += rowH;
    });

    this.y += 6;
  }

  finalize() {
    const totalPages = this.pages.length;
    // Estampar pie de página institucional en todas las páginas
    for (let i = 0; i < totalPages; i++) {
      const cmds = this.pages[i];
      const footY = PAGE_H - 30;
      cmds.push(
        `q 0.60 w ${hexToRgb('#CBD5E1')} RG ${MARGIN_L.toFixed(2)} ${(PAGE_H - footY + 4).toFixed(2)} m ${(MARGIN_L + CONTENT_W).toFixed(2)} ${(PAGE_H - footY + 4).toFixed(2)} l S Q`
      );
      const rawLeft = `Documento Oficial SIGA-UEFP (MINEDEC) · Emitido por: ${this.meta.emitidoPor} · ${this.meta.fechaHora}`;
      const leftText = wrapText(rawLeft, CONTENT_W - 72, 6.5, false, 1)[0];
      const rightText = `Página ${i + 1} de ${totalPages}`;
      const baseY = PAGE_H - footY - 6.8;
      cmds.push(
        `q BT /F1 6.5 Tf ${hexToRgb('#64748B')} rg 1 0 0 1 ${MARGIN_L.toFixed(2)} ${baseY.toFixed(2)} Tm (${encodeWinAnsi(leftText)}) Tj ET Q`
      );
      const rw = measureText(rightText, 7.2, true);
      cmds.push(
        `q BT /F2 7.2 Tf ${hexToRgb('#0F294A')} rg 1 0 0 1 ${(MARGIN_L + CONTENT_W - rw).toFixed(2)} ${baseY.toFixed(2)} Tm (${encodeWinAnsi(rightText)}) Tj ET Q`
      );
    }

    // Construir objetos PDF 1.4 con tabla xref exacta en bytes
    const objects = [];
    const addObj = (body) => {
      objects.push(body);
      return objects.length; // 1-indexed object number
    };

    const catalogId = addObj(null); // 1
    const pagesId = addObj(null); // 2
    const f1Id = addObj('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
    const f2Id = addObj('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
    const f3Id = addObj('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Oblique /Encoding /WinAnsiEncoding >>');

    const imgXObjRefs = [];
    for (const [name, img] of this.images.entries()) {
      if (img.type === 'png') {
        let smaskRef = '';
        if (img.alphaCompressed) {
          const smaskId = addObj({
            dict: `<< /Type /XObject /Subtype /Image /Width ${img.width} /Height ${img.height} /ColorSpace /DeviceGray /BitsPerComponent 8 /Filter /FlateDecode /Length ${img.alphaCompressed.length} >>`,
            stream: img.alphaCompressed,
          });
          smaskRef = ` /SMask ${smaskId} 0 R`;
        }
        const imgId = addObj({
          dict: `<< /Type /XObject /Subtype /Image /Width ${img.width} /Height ${img.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /FlateDecode${smaskRef} /Length ${img.rgbCompressed.length} >>`,
          stream: img.rgbCompressed,
        });
        imgXObjRefs.push(`/${name} ${imgId} 0 R`);
      } else if (img.type === 'jpeg') {
        const cs = img.components === 1 ? '/DeviceGray' : img.components === 4 ? '/DeviceCMYK' : '/DeviceRGB';
        const imgId = addObj({
          dict: `<< /Type /XObject /Subtype /Image /Width ${img.width} /Height ${img.height} /ColorSpace ${cs} /BitsPerComponent 8 /Filter /DCTDecode /Length ${img.data.length} >>`,
          stream: img.data,
        });
        imgXObjRefs.push(`/${name} ${imgId} 0 R`);
      }
    }

    const resourcesStr = `<< /Font << /F1 ${f1Id} 0 R /F2 ${f2Id} 0 R /F3 ${f3Id} 0 R >>${
      imgXObjRefs.length ? ` /XObject << ${imgXObjRefs.join(' ')} >>` : ''
    } >>`;

    const pageIds = [];
    for (const cmds of this.pages) {
      const streamData = zlib.deflateSync(Buffer.from(cmds.join('\n'), 'latin1'));
      const contentId = addObj({
        dict: `<< /Filter /FlateDecode /Length ${streamData.length} >>`,
        stream: streamData,
      });
      const pageId = addObj(
        `<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 ${PAGE_W.toFixed(2)} ${PAGE_H.toFixed(2)}] /Resources ${resourcesStr} /Contents ${contentId} 0 R >>`
      );
      pageIds.push(pageId);
    }

    objects[catalogId - 1] = `<< /Type /Catalog /Pages ${pagesId} 0 R >>`;
    objects[pagesId - 1] = `<< /Type /Pages /Count ${pageIds.length} /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] >>`;

    const infoId = addObj(
      `<< /Title (${encodeWinAnsi(`Expediente Estudiantil - ${this.meta.estudianteNombre}`)}) /Author (${encodeWinAnsi(this.meta.institucion)}) /Subject (${encodeWinAnsi('Expediente Oficial de Asistencia MINEDEC Ecuador')}) /Creator (SIGA-UEFP) >>`
    );

    const chunks = [];
    let offset = 0;
    const pushBuf = (b) => {
      chunks.push(b);
      offset += b.length;
    };
    const pushStr = (s) => pushBuf(Buffer.from(s, 'latin1'));

    pushBuf(Buffer.from([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34, 0x0a, 0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]));

    const xrefOffsets = [0];
    for (let i = 0; i < objects.length; i++) {
      xrefOffsets.push(offset);
      const obj = objects[i];
      pushStr(`${i + 1} 0 obj\n`);
      if (typeof obj === 'string') {
        pushStr(`${obj}\nendobj\n`);
      } else {
        pushStr(`${obj.dict}\nstream\n`);
        pushBuf(obj.stream);
        pushStr('\nendstream\nendobj\n');
      }
    }

    const xrefStart = offset;
    pushStr(`xref\n0 ${objects.length + 1}\n`);
    pushStr('0000000000 65535 f \n');
    for (let i = 1; i < xrefOffsets.length; i++) {
      pushStr(`${String(xrefOffsets[i]).padStart(10, '0')} 00000 n \n`);
    }
    pushStr(
      `trailer\n<< /Size ${objects.length + 1} /Root ${catalogId} 0 R /Info ${infoId} 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`
    );

    return Buffer.concat(chunks);
  }
}

async function generateStudentDossierPdf({
  config,
  estudiante,
  metricas,
  historial_asistencia,
  justificaciones,
  fugas,
  actas,
  derivaciones_dece,
  emitidoPor,
}) {
  const { fechaLarga, fechaHora } = formatFechaLargaEC(new Date());
  const anioNum = new Date().getFullYear();
  const codigoDoc = `EXP-UEFP-${anioNum}-${String(estudiante.id).padStart(5, '0')}`;
  const espStr =
    estudiante.especialidad && estudiante.especialidad !== 'Educación General Básica'
      ? ` ${estudiante.especialidad}`
      : '';
  const cursoLabel = `${estudiante.grado}${espStr} "${estudiante.paralelo}" · ${estudiante.jornada}`;
  const nombreCompleto = `${estudiante.apellidos} ${estudiante.nombres}`;

  const doc = new PdfDocumentBuilder({
    institucion: config.nombre || 'Unidad Educativa Fiscal "Portoviejo"',
    amie: config.codigo_amie || '13H00288',
    estudianteNombre: nombreCompleto,
    cedula: estudiante.cedula,
    cursoLabel,
    codigoDoc,
    emitidoPor: emitidoPor || 'Sistema SIGA-UEFP',
    fechaHora,
  });

  // 1. Registrar Escudo Institucional + QR de verificación
  const shieldImg = decodeShieldDataUrl(config.escudo_data_url);
  if (shieldImg) doc.registerImage('ImShield', shieldImg);

  try {
    const qrPayload = `SIGA-UEFP|AMIE:${config.codigo_amie || '13H00288'}|${codigoDoc}|CI:${estudiante.cedula}|${nombreCompleto}|${fechaHora}`;
    const qrBuf = await QRCode.toBuffer(qrPayload, {
      type: 'png',
      width: 140,
      margin: 1,
      color: { dark: '#0F294A', light: '#FFFFFF' },
    });
    const qrImg = decodeImageBuffer(qrBuf, 'image/png');
    if (qrImg) doc.registerImage('ImQR', qrImg);
  } catch {}

  // =========================================================================
  // ENCABEZADO OFICIAL FORMAL (Escudo UEFP + Datos MINEDEC + Emblema + QR)
  // =========================================================================
  const headerTop = doc.y;
  const headerH = 74;
  doc.fillAndStrokeRect(MARGIN_L, headerTop, CONTENT_W, headerH, '#FFFFFF', '#CBD5E1', 0.7);

  // Logo izquierdo: Escudo Oficial de la Institución
  const logoBoxX = MARGIN_L + 8;
  const logoBoxY = headerTop + 7;
  doc.fillAndStrokeRect(logoBoxX, logoBoxY, 60, 60, '#FFFFFF', '#EAB308', 0.9);
  doc.drawImageFit('ImShield', logoBoxX + 3, logoBoxY + 3, 54, 54);

  // Caja derecha: Sello MINEDEC + QR + Código de Expediente
  const rightW = 122;
  const rightX = MARGIN_L + CONTENT_W - rightW - 6;
  doc.fillAndStrokeRect(rightX, headerTop + 6, rightW, 62, '#F8FAFC', '#CBD5E1', 0.5);
  doc.drawTricolorBar(rightX, headerTop + 6, rightW, 2.8);
  doc.drawImageFit('ImQR', rightX + 4, headerTop + 12, 46, 46);
  doc.text('MINEDEC', rightX + 53, headerTop + 13, { size: 7.4, font: 'F2', color: '#0F294A' });
  doc.text(`AMIE ${config.codigo_amie || '13H00288'}`, rightX + 53, headerTop + 23, { size: 6.6, font: 'F2', color: '#1D5FA7' });
  doc.text(codigoDoc, rightX + 53, headerTop + 33, { size: 5.9, font: 'F2', color: '#334155' });
  doc.text('Año Lectivo', rightX + 53, headerTop + 44, { size: 5.9, font: 'F1', color: '#64748B' });
  doc.text(config.anio_lectivo || '2026 - 2027', rightX + 53, headerTop + 52, { size: 6.4, font: 'F2', color: '#0F172A' });

  // Texto institucional central (siempre contenido estrictamente dentro de centerW)
  const centerX = logoBoxX + 68;
  const centerW = rightX - centerX - 10;
  doc.text('REPÚBLICA DEL ECUADOR', centerX, headerTop + 6, {
    size: 7.5,
    font: 'F2',
    color: '#475569',
    align: 'center',
    maxWidth: centerW,
  });
  doc.text('MINISTERIO DE EDUCACIÓN, DEPORTE Y CULTURA — MINEDEC', centerX, headerTop + 15.5, {
    size: 7.4,
    font: 'F2',
    color: '#1D5FA7',
    align: 'center',
    maxWidth: centerW,
  });
  doc.text((config.nombre || 'UNIDAD EDUCATIVA FISCAL "PORTOVIEJO"').toUpperCase(), centerX, headerTop + 26.5, {
    size: 10.6,
    font: 'F2',
    color: '#0F294A',
    align: 'center',
    maxWidth: centerW,
  });
  const metaLine1 = `${config.zona || 'Zona 4'} · Distrito ${config.distrito || '13D01'} · Régimen ${config.regimen || 'Costa-Galápagos'}`;
  const meta1Wrapped = wrapText(metaLine1, centerW - 4, 6.4, false, 2);
  meta1Wrapped.forEach((ln, idx) => {
    doc.text(ln, centerX, headerTop + 41 + idx * 8.2, {
      size: 6.4,
      font: 'F1',
      color: '#475569',
      align: 'center',
      maxWidth: centerW,
    });
  });
  const addrY = headerTop + 41 + meta1Wrapped.length * 8.2 + 1;
  const metaLine2 = `${config.direccion || 'Av. Universitaria'} · ${config.canton || 'Portoviejo'} – ${config.provincia || 'Manabí'}`;
  const meta2Wrapped = wrapText(metaLine2, centerW - 4, 6.2, false, 1);
  doc.text(meta2Wrapped[0], centerX, Math.min(addrY, headerTop + 61), {
    size: 6.2,
    font: 'F1',
    color: '#64748B',
    align: 'center',
    maxWidth: centerW,
  });

  doc.y = headerTop + headerH + 6;

  // Cinta principal del título del documento
  doc.fillRect(MARGIN_L, doc.y, CONTENT_W, 24, '#0F294A');
  doc.drawTricolorBar(MARGIN_L, doc.y + 21.5, CONTENT_W, 2.5);
  doc.text('EXPEDIENTE INTEGRAL DE ASISTENCIA Y SEGUIMIENTO ESTUDIANTIL', MARGIN_L + 10, doc.y + 6, {
    size: 9.6,
    font: 'F2',
    color: '#FFFFFF',
  });
  doc.text(`Emitido: ${fechaLarga}`, MARGIN_L, doc.y + 7, {
    size: 7.4,
    font: 'F1',
    color: '#FDE68A',
    align: 'right',
    maxWidth: CONTENT_W - 10,
  });
  doc.y += 31;

  // =========================================================================
  // SECCIÓN 1: DATOS DE IDENTIFICACIÓN DEL ESTUDIANTE Y REPRESENTANTE LEGAL
  // =========================================================================
  doc.sectionHeading('1', 'Datos de Identificación del Estudiante y Representante Legal', `Estado: ${estudiante.estado || 'ACTIVO'}`);

  const drawInfoGrid = (pairs) => {
    const colW = CONTENT_W / 2;
    const labelW = 86;
    const valW = colW - labelW - 6;
    for (let i = 0; i < pairs.length; i += 2) {
      const left = pairs[i];
      const right = pairs[i + 1];
      const lLines = wrapText(left.value, valW, 7.6, Boolean(left.bold), 2);
      const rLines = right ? wrapText(right.value, valW, 7.6, Boolean(right.bold), 2) : [''];
      const rowH = Math.max(lLines.length, rLines.length) * 9.5 + 6;
      doc.ensureSpace(rowH + 4);

      const drawCell = (cx, item, lines) => {
        doc.fillAndStrokeRect(cx, doc.y, labelW, rowH, '#F0F4F9', '#CBD5E1', 0.45);
        doc.fillAndStrokeRect(cx + labelW, doc.y, colW - labelW, rowH, '#FFFFFF', '#CBD5E1', 0.45);
        doc.text(item.label, cx + 4, doc.y + 4, { size: 7.1, font: 'F2', color: '#1E3A5F' });
        lines.forEach((ln, idx) => {
          doc.text(ln, cx + labelW + 4, doc.y + 4 + idx * 9.5, {
            size: 7.6,
            font: item.bold ? 'F2' : 'F1',
            color: '#0F172A',
          });
        });
      };

      drawCell(MARGIN_L, left, lLines);
      if (right) {
        drawCell(MARGIN_L + colW, right, rLines);
      } else {
        doc.fillAndStrokeRect(MARGIN_L + colW, doc.y, colW, rowH, '#FFFFFF', '#CBD5E1', 0.45);
      }
      doc.y += rowH;
    }
    doc.y += 7;
  };

  drawInfoGrid([
    { label: 'Estudiante:', value: nombreCompleto, bold: true },
    { label: 'Cédula / ID:', value: estudiante.cedula || '—', bold: true },
    { label: 'Curso y Paralelo:', value: cursoLabel, bold: true },
    { label: 'Docente Tutor/a:', value: estudiante.tutor_nombre || 'Por asignar' },
    {
      label: 'Representante:',
      value: `${estudiante.representante_nombre || '—'} (${estudiante.representante_parentesco || 'Rep. Legal'})`,
      bold: true,
    },
    { label: 'C.I. Representante:', value: estudiante.representante_cedula || '—' },
    { label: 'Teléfono / WA:', value: estudiante.representante_telefono || '—', bold: true },
    { label: 'Dirección:', value: estudiante.direccion || 'Portoviejo, Manabí' },
    {
      label: 'Obs. Médicas:',
      value: estudiante.observaciones_medicas || 'Ninguna registrada',
    },
    { label: 'Correo Rep.:', value: estudiante.representante_email || 'No registrado' },
  ]);

  // =========================================================================
  // SECCIÓN 2: RESUMEN ESTADÍSTICO Y ESTADO NORMATIVO MINEDEC
  // =========================================================================
  doc.sectionHeading('2', 'Resumen Estadístico de Asistencia y Estado Normativo (LOEI)', `Límite Reprobación: ${config.limite_reprobacion_pct}%`);

  doc.ensureSpace(64);
  const t = metricas.totales;
  const kpis = [
    { label: 'Asistencia Efectiva', value: `${metricas.porcentaje_asistencia_efectiva}%`, sub: `${t.total_registros} reg.`, color: '#047857', bg: '#ECFDF5', border: '#A7F3D0' },
    {
      label: 'Máx. % Regla 10%',
      value: `${metricas.max_pct_injustificadas_asignatura}%`,
      sub: metricas.asignatura_mayor_riesgo
        ? metricas.asignatura_mayor_riesgo.nombre.length > 16
          ? `${metricas.asignatura_mayor_riesgo.nombre.slice(0, 14).trim()}...`
          : metricas.asignatura_mayor_riesgo.nombre
        : 'Sin novedad',
      color: metricas.max_pct_injustificadas_asignatura >= 10 ? '#BE123C' : metricas.max_pct_injustificadas_asignatura >= 8 ? '#C2410C' : '#0F294A',
      bg: metricas.max_pct_injustificadas_asignatura >= 10 ? '#FFF1F2' : '#F8FAFC',
      border: metricas.max_pct_injustificadas_asignatura >= 10 ? '#FDA4AF' : '#CBD5E1',
    },
    { label: 'Asistencias (A)', value: String(t.asistencias), sub: `Permisos: ${t.permisos}`, color: '#047857', bg: '#FFFFFF', border: '#CBD5E1' },
    { label: 'Atrasos (AT)', value: String(t.atrasos), sub: `${t.minutos_atraso_total} min acum.`, color: '#B45309', bg: '#FFFBEB', border: '#FDE68A' },
    { label: 'FI + Fugas (FG)', value: String(t.total_injustificadas_computables), sub: `${t.faltas_injustificadas} FI · ${t.fugas} FG`, color: '#BE123C', bg: '#FFF1F2', border: '#FDA4AF' },
    { label: 'Justificadas (FJ)', value: String(t.faltas_justificadas), sub: 'No computan 10%', color: '#0369A1', bg: '#F0F9FF', border: '#BAE6FD' },
  ];

  const gap = 5;
  const kpiW = (CONTENT_W - gap * (kpis.length - 1)) / kpis.length;
  const kpiH = 44;
  kpis.forEach((k, idx) => {
    const kx = MARGIN_L + idx * (kpiW + gap);
    doc.fillAndStrokeRect(kx, doc.y, kpiW, kpiH, k.bg, k.border, 0.6);
    doc.text(k.label, kx + 4, doc.y + 5, { size: 6.4, font: 'F2', color: '#475569', align: 'center', maxWidth: kpiW - 8 });
    doc.text(k.value, kx + 4, doc.y + 16, { size: 12.5, font: 'F2', color: k.color, align: 'center', maxWidth: kpiW - 8 });
    doc.text(k.sub, kx + 4, doc.y + 33, { size: 6.2, font: 'F1', color: '#64748B', align: 'center', maxWidth: kpiW - 8 });
  });
  doc.y += kpiH + 6;

  // Banner de Estado Normativo y Alertas Activas
  const stMeta = ESTADO_10_LABELS[metricas.estado_normativo_general] || ESTADO_10_LABELS.NORMAL;
  const alertList = metricas.alertas || [];
  if (alertList.length === 0) {
    doc.ensureSpace(22);
    doc.fillAndStrokeRect(MARGIN_L, doc.y, CONTENT_W, 19, stMeta.bg, stMeta.border, 0.6);
    doc.text(
      `ESTADO NORMATIVO MINEDEC: ${stMeta.label.toUpperCase()} — El estudiante no presenta alertas normativas activas en el año lectivo.`,
      MARGIN_L + 8,
      doc.y + 5.5,
      { size: 7.5, font: 'F2', color: stMeta.text }
    );
    doc.y += 25;
  } else {
    doc.ensureSpace(34);
    doc.fillAndStrokeRect(MARGIN_L, doc.y, CONTENT_W, 17, stMeta.bg, stMeta.border, 0.6);
    doc.text(
      `ESTADO NORMATIVO GENERAL: ${stMeta.label.toUpperCase()} · ALERTAS ACTIVAS (${alertList.length})`,
      MARGIN_L + 8,
      doc.y + 4.8,
      { size: 7.6, font: 'F2', color: stMeta.text }
    );
    doc.y += 19;

    for (const al of alertList) {
      const boxFill = al.nivel === 'CRITICA' ? '#FFF1F2' : al.nivel === 'ALTA' ? '#FFF7ED' : '#FFFBEB';
      const boxBorder = al.nivel === 'CRITICA' ? '#FDA4AF' : al.nivel === 'ALTA' ? '#FDBA74' : '#FDE68A';
      const titleColor = al.nivel === 'CRITICA' ? '#9F1239' : al.nivel === 'ALTA' ? '#9A3412' : '#92400E';
      const detLines = wrapText(`${al.detalle} (${al.articulo_loei}) — Acción: ${al.accion_recomendada}`, CONTENT_W - 14, 7.0, false, 3);
      const boxH = 14 + detLines.length * 8.8 + 5;
      doc.ensureSpace(boxH + 3);
      doc.fillAndStrokeRect(MARGIN_L, doc.y, CONTENT_W, boxH, boxFill, boxBorder, 0.5);
      doc.text(`[${al.nivel}] ${al.titulo}`, MARGIN_L + 7, doc.y + 4, { size: 7.4, font: 'F2', color: titleColor });
      detLines.forEach((ln, idx) => {
        doc.text(ln, MARGIN_L + 7, doc.y + 14 + idx * 8.8, { size: 7.0, font: 'F1', color: '#334155' });
      });
      doc.y += boxH + 3;
    }
    doc.y += 4;
  }

  // =========================================================================
  // SECCIÓN 3: CONTROL DE LA REGLA DEL 10 % POR ASIGNATURA
  // =========================================================================
  doc.sectionHeading('3', 'Control de la Regla del 10 % de Inasistencias Injustificadas por Asignatura', 'Reglamento General LOEI');

  if (metricas.por_asignatura && metricas.por_asignatura.length > 0) {
    const subjRows = metricas.por_asignatura.map((s) => ({
      ...s,
      _rowBg:
        s.estado_10pct === 'REPROBACION_10PCT'
          ? '#FFF1F2'
          : s.estado_10pct === 'RIESGO_CRITICO'
          ? '#FFF7ED'
          : null,
    }));

    doc.drawTable(
      [
        { label: 'Asignatura', key: 'nombre', width: 132, bold: true },
        { label: 'Docente', key: 'docente_nombre', width: 100 },
        { label: 'H. Año', key: 'horas_anuales_planificadas', width: 34, align: 'center' },
        { label: 'Lím. 10%', render: (r) => `${r.horas_limite_10pct}h`, width: 36, align: 'center' },
        { label: 'FI', key: 'faltas_injustificadas', width: 24, align: 'center', bold: true, color: '#BE123C' },
        { label: 'FG', key: 'fugas', width: 24, align: 'center', bold: true, color: '#7E22CE' },
        { label: 'FJ', key: 'faltas_justificadas', width: 24, align: 'center', color: '#0369A1' },
        { label: 'AT', key: 'atrasos', width: 24, align: 'center', color: '#B45309' },
        {
          label: '% Injust.',
          render: (r) => `${r.porcentaje_injustificadas}%`,
          width: 44,
          align: 'center',
          bold: true,
          color: (r) => (r.porcentaje_injustificadas >= 10 ? '#BE123C' : r.porcentaje_injustificadas >= 8 ? '#C2410C' : '#0F294A'),
        },
        {
          label: 'Estado Normativo',
          render: (r) => (ESTADO_10_LABELS[r.estado_10pct] || ESTADO_10_LABELS.NORMAL).label,
          width: 81.28,
          bold: true,
          color: (r) => (ESTADO_10_LABELS[r.estado_10pct] || ESTADO_10_LABELS.NORMAL).text,
        },
      ],
      subjRows,
      { fontSize: 6.9, rowPadY: 3 }
    );
  } else {
    doc.text('No existen asignaturas configuradas para este curso.', MARGIN_L + 4, doc.y, { size: 7.5, font: 'F3', color: '#64748B' });
    doc.y += 14;
  }

  // =========================================================================
  // SECCIÓN 4: JUSTIFICACIONES, FUGAS, ACTAS Y DERIVACIONES DECE
  // =========================================================================
  doc.sectionHeading('4', 'Seguimiento Normativo: Justificaciones, Fugas, Actas y DECE', 'Arts. 46, 171 y 172 LOEI');

  const drawSubHeading = (txt, hasRows = false) => {
    doc.ensureSpace(hasRows ? 62 : 26);
    doc.text(txt, MARGIN_L + 2, doc.y, { size: 7.8, font: 'F2', color: '#1D5FA7' });
    doc.y += 12;
  };

  // 4.1 Justificaciones
  drawSubHeading(`4.1 Justificaciones de Inasistencias (${justificaciones.length})`, justificaciones.length > 0);
  if (justificaciones.length > 0) {
    doc.drawTable(
      [
        { label: 'Código', key: 'codigo_tramite', width: 68, bold: true },
        { label: 'Período (Días)', render: (r) => `${formatFechaEC(r.fecha_inicio)} - ${formatFechaEC(r.fecha_fin)} (${r.dias_ausencia}d)`, width: 106 },
        { label: 'Motivo / Respaldo', render: (r) => `${MOTIVO_JUST_MAP[r.motivo_categoria] || r.motivo_categoria} · ${r.tipo_respaldo}`, width: 132 },
        { label: 'Instancia', render: (r) => (r.instancia_competente === 'INSPECTOR_GENERAL' ? 'Insp. General' : 'Doc. Tutor'), width: 58 },
        {
          label: 'Estado',
          key: 'estado',
          width: 55,
          align: 'center',
          bold: true,
          color: (r) => (r.estado === 'APROBADA' ? '#047857' : r.estado === 'RECHAZADA' ? '#BE123C' : '#B45309'),
        },
        { label: 'Responsable', render: (r) => r.revisado_por_nombre || r.registrado_por_nombre || '—', width: 104.28 },
      ],
      justificaciones,
      { fontSize: 6.7, rowPadY: 2.8 }
    );
  } else {
    doc.text('No registra solicitudes de justificación en el período actual.', MARGIN_L + 6, doc.y, { size: 7.2, font: 'F3', color: '#64748B' });
    doc.y += 14;
  }

  // 4.2 Incidentes de Fuga (Art. 172)
  drawSubHeading(`4.2 Incidentes de Fuga / Abandono sin Autorización — Art. 172 (${fugas.length})`, fugas.length > 0);
  if (fugas.length > 0) {
    doc.drawTable(
      [
        { label: 'Código', key: 'codigo', width: 66, bold: true, color: '#7E22CE' },
        { label: 'Fecha / Hora', render: (r) => `${formatFechaEC(r.fecha)} ${r.hora_incidente}`, width: 76 },
        { label: 'Tipo y Lugar', render: (r) => `${r.tipo_fuga === 'ESTABLECIMIENTO' ? 'Abandono Plantel' : 'Hora Clase'} — ${r.lugar_reportado}`, width: 138 },
        { label: 'Reportado por', render: (r) => r.reportado_por_nombre || '—', width: 100 },
        {
          label: 'Notif. Rep.',
          render: (r) => (r.notificado_representante ? `SÍ (${r.medio_notificacion || 'Reg.'})` : 'PENDIENTE'),
          width: 68,
          align: 'center',
          bold: true,
          color: (r) => (r.notificado_representante ? '#047857' : '#BE123C'),
        },
        { label: 'Estado', render: (r) => String(r.estado || '').replace(/_/g, ' '), width: 75.28, align: 'center', bold: true },
      ],
      fugas,
      { fontSize: 6.7, rowPadY: 2.8 }
    );
  } else {
    doc.text('No registra incidentes de fuga ni abandono de jornada.', MARGIN_L + 6, doc.y, { size: 7.2, font: 'F3', color: '#64748B' });
    doc.y += 14;
  }

  // 4.3 Actas de Compromiso
  drawSubHeading(`4.3 Actas de Compromiso Institucional (${actas.length})`, actas.length > 0);
  if (actas.length > 0) {
    doc.drawTable(
      [
        { label: 'Código', key: 'codigo', width: 68, bold: true },
        { label: 'Fecha', render: (r) => formatFechaEC(r.fecha), width: 58 },
        { label: 'Motivo', render: (r) => MOTIVO_ACTA_MAP[r.motivo] || r.motivo, width: 108 },
        { label: 'Antecedentes / Compromisos', render: (r) => `${r.antecedentes}`, width: 148 },
        { label: 'Emitido por', render: (r) => r.emitido_por_nombre || 'Inspección General', width: 79 },
        {
          label: 'Estado',
          key: 'estado',
          width: 62.28,
          align: 'center',
          bold: true,
          color: (r) => (r.estado === 'CUMPLIDA' ? '#047857' : r.estado === 'INCUMPLIDA' ? '#BE123C' : '#B45309'),
        },
      ],
      actas,
      { fontSize: 6.7, rowPadY: 2.8 }
    );
  } else {
    doc.text('No registra actas de compromiso suscritas.', MARGIN_L + 6, doc.y, { size: 7.2, font: 'F3', color: '#64748B' });
    doc.y += 14;
  }

  // 4.4 Derivaciones DECE
  drawSubHeading(`4.4 Derivaciones y Seguimiento DECE (${derivaciones_dece.length})`, derivaciones_dece.length > 0);
  if (derivaciones_dece.length > 0) {
    doc.drawTable(
      [
        { label: 'Código', key: 'codigo', width: 68, bold: true },
        { label: 'Fecha', render: (r) => formatFechaEC(r.fecha_derivacion), width: 58 },
        { label: 'Motivo', render: (r) => MOTIVO_DECE_MAP[r.motivo] || r.motivo, width: 115 },
        { label: 'Urgencia', key: 'urgencia', width: 48, align: 'center', bold: true, color: (r) => (r.urgencia === 'URGENTE' ? '#BE123C' : '#C2410C') },
        { label: 'Intervención / Seguimiento DECE', render: (r) => r.acciones_realizadas || r.descripcion, width: 162 },
        { label: 'Estado', render: (r) => String(r.estado || '').replace(/_/g, ' '), width: 72.28, align: 'center', bold: true },
      ],
      derivaciones_dece,
      { fontSize: 6.7, rowPadY: 2.8 }
    );
  } else {
    doc.text('No registra derivaciones activas al Departamento de Consejería Estudiantil (DECE).', MARGIN_L + 6, doc.y, { size: 7.2, font: 'F3', color: '#64748B' });
    doc.y += 14;
  }

  // =========================================================================
  // SECCIÓN 5: HISTORIAL RECIENTE DE ASISTENCIA DIARIA (Últimos 30 registros)
  // =========================================================================
  const recentHist = (historial_asistencia || []).slice(0, 30);
  doc.sectionHeading('5', `Historial Reciente de Asistencia Diaria (Últimos ${recentHist.length} registros)`, 'Trazabilidad de Responsables');

  if (recentHist.length > 0) {
    const estadoColor = (st) => {
      if (st === 'FI') return '#BE123C';
      if (st === 'FG') return '#7E22CE';
      if (st === 'AT') return '#B45309';
      if (st === 'FJ') return '#0369A1';
      return '#047857';
    };
    doc.drawTable(
      [
        { label: 'Fecha', render: (r) => formatFechaEC(r.fecha), width: 58, bold: true },
        { label: 'Trim.', render: (r) => `T${r.trimestre}`, width: 28, align: 'center' },
        { label: 'Asignatura / Hora', render: (r) => `${r.asignatura_nombre || 'Jornada'} · H${r.hora_clase}`, width: 132 },
        { label: 'Est.', key: 'estado', width: 32, align: 'center', bold: true, color: (r) => estadoColor(r.estado) },
        { label: 'Min.', render: (r) => (r.minutos_atraso > 0 ? `${r.minutos_atraso}m` : '—'), width: 28, align: 'center' },
        { label: 'Responsable de Toma', render: (r) => r.registrado_por_nombre || '—', width: 120 },
        { label: 'Observación', render: (r) => r.observacion || '—', width: 125.28 },
      ],
      recentHist,
      { fontSize: 6.6, rowPadY: 2.5 }
    );
    doc.ensureSpace(14);
    doc.text(
      'Nomenclatura oficial MINEDEC: A = Asistencia · AT = Atraso · FI = Falta Injustificada · FJ = Falta Justificada · FG = Fuga (Art. 172) · PE = Permiso Autorizado.',
      MARGIN_L + 2,
      doc.y - 2,
      { size: 6.6, font: 'F3', color: '#475569' }
    );
    doc.y += 12;
  } else {
    doc.text('Aún no existen registros diarios de asistencia para este estudiante.', MARGIN_L + 6, doc.y, { size: 7.2, font: 'F3', color: '#64748B' });
    doc.y += 14;
  }

  // =========================================================================
  // SECCIÓN 6: BASE LEGAL Y CUADRO OFICIAL DE FIRMAS Y SELLOS
  // =========================================================================
  doc.ensureSpace(172);
  doc.sectionHeading('6', 'Certificación Normativa y Firmas de Responsabilidad', `Portoviejo, ${fechaLarga}`);

  const legalNote =
    `El presente expediente oficial es emitido por la ${config.nombre || 'Unidad Educativa Fiscal "Portoviejo"'} (AMIE ${config.codigo_amie || '13H00288'}) ` +
    'en cumplimiento de la Ley Orgánica de Educación Intercultural (LOEI), su Reglamento General (Arts. 45, 46, 170, 171 y 172) y las directrices vigentes del MINEDEC Ecuador, para fines de control de asistencia, seguimiento pedagógico, notificación a representantes legales, Junta de Curso y archivo institucional.';
  const legalLines = wrapText(legalNote, CONTENT_W - 12, 7.2, false, 4);
  const legalH = legalLines.length * 9.5 + 8;
  doc.fillAndStrokeRect(MARGIN_L, doc.y, CONTENT_W, legalH, '#F8FAFC', '#CBD5E1', 0.5);
  legalLines.forEach((ln, idx) => {
    doc.text(ln, MARGIN_L + 6, doc.y + 4.5 + idx * 9.5, { size: 7.2, font: 'F1', color: '#334155' });
  });
  doc.y += legalH + 34;

  // Determinar Vicerrector correspondiente a la jornada del estudiante
  const vicerrectorNombre =
    estudiante.jornada === 'Vespertina' && config.vicerrector_vespertina_nombre
      ? config.vicerrector_vespertina_nombre
      : config.vicerrector_nombre || 'Vicerrector / Vicerrectora';

  const drawSignatureRow = (sigs) => {
    const gapSig = 18;
    const colW = (CONTENT_W - gapSig * (sigs.length - 1)) / sigs.length;
    sigs.forEach((sig, i) => {
      const sx = MARGIN_L + i * (colW + gapSig);
      doc.line(sx + 8, doc.y, sx + colW - 8, doc.y, '#0F294A', 0.75);
      const nameLines = wrapText(sig.nombre || '________________________', colW - 4, 7.5, true, 2);
      nameLines.forEach((ln, idx) => {
        doc.text(ln, sx, doc.y + 4 + idx * 9, { size: 7.5, font: 'F2', color: '#0F172A', align: 'center', maxWidth: colW });
      });
      const cargoY = doc.y + 4 + nameLines.length * 9 + 1;
      doc.text(sig.cargo, sx, cargoY, { size: 6.8, font: 'F1', color: '#475569', align: 'center', maxWidth: colW });
      if (sig.extra) {
        doc.text(sig.extra, sx, cargoY + 8.5, { size: 6.4, font: 'F3', color: '#64748B', align: 'center', maxWidth: colW });
      }
    });
    doc.y += 52;
  };

  // Fila 1 de autoridades: Inspector General, Vicerrector de Jornada, Rector/a
  drawSignatureRow([
    {
      nombre: config.inspector_general_nombre || 'Inspector General',
      cargo: 'Inspector General (Art. 46 LOEI)',
      extra: 'Sello de Inspección General',
    },
    {
      nombre: vicerrectorNombre,
      cargo: `Vicerrector/a — Jornada ${estudiante.jornada}`,
      extra: 'Gestión Pedagógica (Art. 45 LOEI)',
    },
    {
      nombre: config.rector_nombre || 'Rector / Rectora',
      cargo: 'Rector/a — Máxima Autoridad',
      extra: 'Visto Bueno y Sello Institucional',
    },
  ]);

  // Fila 2: Docente Tutor, (DECE si aplica), Representante Legal
  const secondRow = [
    {
      nombre: estudiante.tutor_nombre || 'Docente Tutor / Guía',
      cargo: `Docente Tutor — ${estudiante.grado} "${estudiante.paralelo}"`,
      extra: 'Seguimiento Académico',
    },
  ];
  if (derivaciones_dece.length > 0) {
    secondRow.push({
      nombre: config.coordinador_dece_nombre || 'Coordinación DECE',
      cargo: 'Departamento de Consejería (DECE)',
      extra: 'Acompañamiento Psicosocial',
    });
  }
  secondRow.push({
    nombre: estudiante.representante_nombre || 'Representante Legal',
    cargo: `Representante Legal (${estudiante.representante_parentesco || 'Rep.'})`,
    extra: `C.I. ${estudiante.representante_cedula || '—'} · Constancia de Recibido`,
  });
  drawSignatureRow(secondRow);

  return {
    buffer: doc.finalize(),
    codigoDoc,
    filename: `Expediente_UEFP_${String(estudiante.apellidos || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-zA-Z0-9]+/g, '_')}_${String(estudiante.nombres || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-zA-Z0-9]+/g, '_')}_${estudiante.cedula}.pdf`.replace(/_+/g, '_'),
  };
}

module.exports = {
  generateStudentDossierPdf,
};
