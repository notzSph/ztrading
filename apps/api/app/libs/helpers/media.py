from __future__ import annotations

import binascii
import struct
import zlib
from pathlib import Path
from uuid import uuid4

from fastapi import HTTPException, UploadFile, status


PNG_SIGNATURE = b"\x89PNG\r\n\x1a\n"
MAX_IMAGE_BYTES = 5 * 1024 * 1024
MAX_IMAGE_PIXELS = 4_000_000
MAX_IMAGE_SIDE = 4096


def _png_chunk(kind: bytes, data: bytes) -> bytes:
    checksum = binascii.crc32(kind)
    checksum = binascii.crc32(data, checksum) & 0xFFFFFFFF
    return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", checksum)


def sanitize_png(contents: bytes) -> bytes:
    """Validate and strip a non-interlaced PNG to safe structural chunks."""
    if len(contents) > MAX_IMAGE_BYTES:
        raise ValueError("Image must be 5 MB or smaller")
    if not contents.startswith(PNG_SIGNATURE):
        raise ValueError("Only PNG images are supported")

    offset = len(PNG_SIGNATURE)
    ihdr: bytes | None = None
    palette: bytes | None = None
    transparency: bytes | None = None
    idat_parts: list[bytes] = []
    saw_end = False

    while offset + 12 <= len(contents):
        length = struct.unpack(">I", contents[offset : offset + 4])[0]
        if length > MAX_IMAGE_BYTES or offset + 12 + length > len(contents):
            raise ValueError("Malformed PNG image")
        kind = contents[offset + 4 : offset + 8]
        data = contents[offset + 8 : offset + 8 + length]
        stored_crc = struct.unpack(">I", contents[offset + 8 + length : offset + 12 + length])[0]
        checksum = binascii.crc32(kind)
        checksum = binascii.crc32(data, checksum) & 0xFFFFFFFF
        if checksum != stored_crc:
            raise ValueError("Malformed PNG image")
        offset += 12 + length

        if kind == b"IHDR":
            if ihdr is not None or length != 13:
                raise ValueError("Malformed PNG image")
            ihdr = data
        elif kind == b"PLTE":
            palette = data
        elif kind == b"tRNS":
            transparency = data
        elif kind == b"IDAT":
            idat_parts.append(data)
        elif kind == b"IEND":
            if length != 0:
                raise ValueError("Malformed PNG image")
            saw_end = True
            break
        elif kind[:1].isupper():
            raise ValueError("Unsupported PNG structure")

    if not saw_end or offset != len(contents) or ihdr is None or not idat_parts:
        raise ValueError("Malformed PNG image")

    width, height, bit_depth, color_type, compression, filtering, interlace = struct.unpack(">IIBBBBB", ihdr)
    if (
        width < 1
        or height < 1
        or width > MAX_IMAGE_SIDE
        or height > MAX_IMAGE_SIDE
        or width * height > MAX_IMAGE_PIXELS
        or compression != 0
        or filtering != 0
        or interlace != 0
    ):
        raise ValueError("Unsupported PNG dimensions or encoding")

    channels_by_type = {0: 1, 2: 3, 3: 1, 4: 2, 6: 4}
    valid_depths = {0: {1, 2, 4, 8, 16}, 2: {8, 16}, 3: {1, 2, 4, 8}, 4: {8, 16}, 6: {8, 16}}
    if color_type not in channels_by_type or bit_depth not in valid_depths[color_type]:
        raise ValueError("Unsupported PNG color format")
    if color_type == 3 and not palette:
        raise ValueError("Malformed indexed PNG image")

    row_bytes = (width * channels_by_type[color_type] * bit_depth + 7) // 8
    expected_size = height * (row_bytes + 1)
    decompressor = zlib.decompressobj()
    try:
        raw = decompressor.decompress(b"".join(idat_parts), expected_size + 1)
        if len(raw) > expected_size or decompressor.unconsumed_tail:
            raise ValueError("PNG decompressed data exceeds its declared dimensions")
        raw += decompressor.flush(expected_size + 1 - len(raw))
    except zlib.error as exc:
        raise ValueError("Malformed PNG image") from exc
    if len(raw) != expected_size or not decompressor.eof or decompressor.unused_data:
        raise ValueError("Malformed PNG image")
    for row in range(height):
        if raw[row * (row_bytes + 1)] > 4:
            raise ValueError("Malformed PNG scanline filter")

    output = bytearray(PNG_SIGNATURE)
    output.extend(_png_chunk(b"IHDR", ihdr))
    if palette is not None:
        output.extend(_png_chunk(b"PLTE", palette))
    if transparency is not None:
        output.extend(_png_chunk(b"tRNS", transparency))
    output.extend(_png_chunk(b"IDAT", zlib.compress(raw, level=9)))
    output.extend(_png_chunk(b"IEND", b""))
    return bytes(output)


async def store_safe_png(upload: UploadFile, directory: Path) -> str:
    if upload.content_type != "image/png":
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Only PNG images are supported")
    contents = await upload.read(MAX_IMAGE_BYTES + 1)
    try:
        sanitized = sanitize_png(contents)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc

    directory.mkdir(parents=True, exist_ok=True)
    filename = f"{uuid4().hex}.png"
    destination = directory / filename
    destination.write_bytes(sanitized)
    return filename


def remove_managed_file(directory: Path, filename: str | None) -> None:
    if not filename or not filename.endswith(".png") or len(filename) != 36:
        return
    path = directory / filename
    try:
        path.unlink(missing_ok=True)
    except OSError:
        # Database state remains authoritative; stale files can be cleaned separately.
        pass
