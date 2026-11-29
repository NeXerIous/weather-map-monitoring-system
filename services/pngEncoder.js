const { deflateSync } = require('node:zlib');

const PNG_SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const CRC_TABLE = new Uint32Array(256);

for (let index = 0; index < CRC_TABLE.length; index += 1) {
    let value = index;

    for (let bit = 0; bit < 8; bit += 1) {
        value = (value & 1) ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
    }

    CRC_TABLE[index] = value >>> 0;
}

function crc32(buffer) {
    let crc = 0xffffffff;

    for (const byte of buffer) {
        crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
    }

    return (crc ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
    const typeBuffer = Buffer.from(type, 'ascii');
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length, 0);

    const checksumInput = Buffer.concat([typeBuffer, data]);
    const checksum = Buffer.alloc(4);
    checksum.writeUInt32BE(crc32(checksumInput), 0);

    return Buffer.concat([length, typeBuffer, data, checksum]);
}

function encodeRgbaPng(width, height, rgba) {
    const bytesPerRow = width * 4;
    const scanlines = Buffer.alloc((bytesPerRow + 1) * height);

    for (let row = 0; row < height; row += 1) {
        const targetOffset = row * (bytesPerRow + 1);
        scanlines[targetOffset] = 0;
        rgba.copy(scanlines, targetOffset + 1, row * bytesPerRow, (row + 1) * bytesPerRow);
    }

    const header = Buffer.alloc(13);
    header.writeUInt32BE(width, 0);
    header.writeUInt32BE(height, 4);
    header[8] = 8; // bit depth
    header[9] = 6; // RGBA
    header[10] = 0; // compression
    header[11] = 0; // filter
    header[12] = 0; // no interlace

    return Buffer.concat([
        PNG_SIGNATURE,
        makeChunk('IHDR', header),
        makeChunk('IDAT', deflateSync(scanlines)),
        makeChunk('IEND', Buffer.alloc(0))
    ]);
}

module.exports = { encodeRgbaPng };
