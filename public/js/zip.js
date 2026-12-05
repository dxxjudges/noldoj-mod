// public/js/zip.js —— 浏览器与 Node.js 通用的零依赖标准 ZIP 打包器（用于一键导出 .nmod）
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.NoldOJZip = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const CRC_TABLE = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
    CRC_TABLE[i] = c >>> 0;
  }

  function crc32(bytes) {
    let c = 0xFFFFFFFF;
    for (let i = 0; i < bytes.length; i++) {
      c = CRC_TABLE[(c ^ bytes[i]) & 0xFF] ^ (c >>> 8);
    }
    return (c ^ 0xFFFFFFFF) >>> 0;
  }

  function toUtf8Bytes(input) {
    if (input instanceof Uint8Array) return input;
    return new TextEncoder().encode(String(input ?? ''));
  }

  function writeU16(arr, off, v) {
    arr[off] = v & 0xFF;
    arr[off + 1] = (v >>> 8) & 0xFF;
  }

  function writeU32(arr, off, v) {
    arr[off] = v & 0xFF;
    arr[off + 1] = (v >>> 8) & 0xFF;
    arr[off + 2] = (v >>> 16) & 0xFF;
    arr[off + 3] = (v >>> 24) & 0xFF;
  }

  function concatBytes(chunks) {
    let total = 0;
    for (const c of chunks) total += c.length;
    const out = new Uint8Array(total);
    let pos = 0;
    for (const c of chunks) {
      out.set(c, pos);
      pos += c.length;
    }
    return out;
  }

  /**
   * 生成标准 ZIP (Stored, UTF-8) Uint8Array，兼容 AdmZip 与操作系统解压
   * @param {Array<{ path: string, content: string|Uint8Array }>} files
   * @returns {Uint8Array}
   */
  function buildZipBytes(files) {
    const localParts = [];
    const centralParts = [];
    let offset = 0;

    for (const f of files) {
      const cleanPath = String(f.path || f.name || '').replace(/\\/g, '/').replace(/^\/+/, '');
      if (!cleanPath || cleanPath.includes('..')) {
        throw new Error('Unsafe archive entry path: ' + cleanPath);
      }
      const nameBytes = toUtf8Bytes(cleanPath);
      const dataBytes = toUtf8Bytes(f.content);
      const crc = crc32(dataBytes);

      const lh = new Uint8Array(30);
      writeU32(lh, 0, 0x04034B50);
      writeU16(lh, 4, 20);
      writeU16(lh, 6, 0x0800); // UTF-8
      writeU16(lh, 8, 0);      // Stored (zero dependency in browser & Node)
      writeU32(lh, 14, crc);
      writeU32(lh, 18, dataBytes.length);
      writeU32(lh, 22, dataBytes.length);
      writeU16(lh, 26, nameBytes.length);
      writeU16(lh, 28, 0);

      localParts.push(lh, nameBytes, dataBytes);

      const ch = new Uint8Array(46);
      writeU32(ch, 0, 0x02014B50);
      writeU16(ch, 4, 20);
      writeU16(ch, 6, 20);
      writeU16(ch, 8, 0x0800);
      writeU16(ch, 10, 0);
      writeU32(ch, 16, crc);
      writeU32(ch, 20, dataBytes.length);
      writeU32(ch, 24, dataBytes.length);
      writeU16(ch, 28, nameBytes.length);
      writeU32(ch, 42, offset);

      centralParts.push(ch, nameBytes);
      offset += lh.length + nameBytes.length + dataBytes.length;
    }

    const centralDir = concatBytes(centralParts);
    const eocd = new Uint8Array(22);
    writeU32(eocd, 0, 0x06054B50);
    writeU16(eocd, 8, files.length);
    writeU16(eocd, 10, files.length);
    writeU32(eocd, 12, centralDir.length);
    writeU32(eocd, 16, offset);

    return concatBytes([...localParts, centralDir, eocd]);
  }

  return { buildZipBytes, crc32 };
});
