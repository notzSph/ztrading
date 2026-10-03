from __future__ import annotations

import binascii
from io import BytesIO
import struct
import zlib
from pathlib import Path
from uuid import uuid4

from fastapi import HTTPException, UploadFile, status
from starlette.responses import JSONResponse
from starlette.types import ASGIApp, Message, Receive, Scope, Send


PNG_SIGNATURE = b"\x89PNG\r\n\x1a\n"
JPEG_SIGNATURE = b"\xff\xd8\xff"
MAX_IMAGE_BYTES = 5 * 1024 * 1024
MAX_UPLOAD_REQUEST_BYTES = MAX_IMAGE_BYTES + (128 * 1024)
MAX_IMAGE_PIXELS = 4_000_000
MAX_IMAGE_SIDE = 4096


class _RequestBodyTooLarge(Exception):
    pass


class UploadBodyLimitMiddleware:
    """Bound multipart upload requests before FastAPI parses them."""

    def __init__(
        self,
        app: ASGIApp,
        *,
        upload_paths: set[str] | frozenset[str],
        upload_path_affixes: tuple[tuple[str, str], ...] = (),
        max_body_bytes: int = MAX_UPLOAD_REQUEST_BYTES,
    ) -> None:
        self.app = app
        self.upload_paths = frozenset(upload_paths)
        self.upload_path_affixes = upload_path_affixes
        self.max_body_bytes = max_body_bytes

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        path = scope.get("path", "")
        is_upload_path = path in self.upload_paths or any(
            path.startswith(prefix) and path.endswith(suffix)
            for prefix, suffix in self.upload_path_affixes
        )
        if (
            scope["type"] != "http"
            or scope.get("method") != "POST"
            or not is_upload_path
        ):
            await self.app(scope, receive, send)
            return

        headers = dict(scope.get("headers", []))
        content_length = headers.get(b"content-length")
        if content_length is not None:
            try:
                declared_size = int(content_length)
            except ValueError:
                await self._reject(scope, receive, send, status.HTTP_400_BAD_REQUEST, "Invalid Content-Length")
                return
            if declared_size < 0:
                await self._reject(scope, receive, send, status.HTTP_400_BAD_REQUEST, "Invalid Content-Length")
                return
            if declared_size > self.max_body_bytes:
                await self._reject(scope, receive, send, status.HTTP_413_REQUEST_ENTITY_TOO_LARGE, "Upload request is too large")
                return

        consumed = 0

        async def limited_receive() -> Message:
            nonlocal consumed
            message = await receive()
            if message["type"] == "http.request":
                consumed += len(message.get("body", b""))
                if consumed > self.max_body_bytes:
                    raise _RequestBodyTooLarge
            return message

        try:
            await self.app(scope, limited_receive, send)
        except _RequestBodyTooLarge:
            await self._reject(scope, receive, send, status.HTTP_413_REQUEST_ENTITY_TOO_LARGE, "Upload request is too large")

    @staticmethod
    async def _reject(
        scope: Scope,
        receive: Receive,
        send: Send,
        status_code: int,
        detail: str,
    ) -> None:
        response = JSONResponse(status_code=status_code, content={"detail": detail})
        await response(scope, receive, send)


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
    idat_ended = False

    while offset + 12 <= len(contents):
        length = struct.unpack(">I", contents[offset : offset + 4])[0]
        if length > MAX_IMAGE_BYTES or offset + 12 + length > len(contents):
            raise ValueError("Malformed PNG image")
        kind = contents[offset + 4 : offset + 8]
        data = contents[offset + 8 : offset + 8 + length]
        if len(kind) != 4 or not all(
            ord("A") <= byte <= ord("Z") or ord("a") <= byte <= ord("z")
            for byte in kind
        ) or not chr(kind[2]).isupper():
            raise ValueError("Malformed PNG image")
        stored_crc = struct.unpack(">I", contents[offset + 8 + length : offset + 12 + length])[0]
        checksum = binascii.crc32(kind)
        checksum = binascii.crc32(data, checksum) & 0xFFFFFFFF
        if checksum != stored_crc:
            raise ValueError("Malformed PNG image")
        offset += 12 + length

        if kind == b"IHDR":
            if ihdr is not None or length != 13 or offset != len(PNG_SIGNATURE) + 25:
                raise ValueError("Malformed PNG image")
            ihdr = data
        elif kind == b"PLTE":
            if ihdr is None or palette is not None or idat_parts or length == 0 or length % 3 or length > 768:
                raise ValueError("Malformed PNG image")
            palette = data
        elif kind == b"tRNS":
            if ihdr is None or transparency is not None or idat_parts:
                raise ValueError("Malformed PNG image")
            transparency = data
        elif kind == b"IDAT":
            if ihdr is None or idat_ended:
                raise ValueError("Malformed PNG image")
            idat_parts.append(data)
        elif kind == b"IEND":
            if length != 0 or ihdr is None or not idat_parts:
                raise ValueError("Malformed PNG image")
            saw_end = True
            break
        elif kind[:1].isupper():
            raise ValueError("Unsupported PNG structure")
        elif idat_parts:
            idat_ended = True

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
    if color_type in {0, 4} and palette is not None:
        raise ValueError("Malformed PNG image")
    if color_type == 3 and (
        palette is None or len(palette) // 3 > 2**bit_depth
    ):
        raise ValueError("Malformed indexed PNG image")
    if transparency is not None:
        valid_transparency = (
            (color_type == 0 and len(transparency) == 2)
            or (color_type == 2 and len(transparency) == 6)
            or (
                color_type == 3
                and palette is not None
                and 0 < len(transparency) <= len(palette) // 3
            )
        )
        if not valid_transparency:
            raise ValueError("Malformed PNG transparency")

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


def sanitize_jpeg_to_png(contents: bytes) -> bytes:
    """Decode a JPEG and re-encode its pixels as metadata-free PNG."""
    if len(contents) > MAX_IMAGE_BYTES:
        raise ValueError("Image must be 5 MB or smaller")
    if not contents.startswith(JPEG_SIGNATURE):
        raise ValueError("The uploaded file is not a valid JPEG image")

    try:
        from PIL import Image, UnidentifiedImageError
    except ImportError as exc:  # Pillow is supplied by the existing matplotlib dependency.
        raise ValueError("JPEG processing is unavailable") from exc

    try:
        with Image.open(BytesIO(contents)) as candidate:
            if candidate.format != "JPEG":
                raise ValueError("The uploaded file is not a valid JPEG image")
            width, height = candidate.size
            if (
                width < 1
                or height < 1
                or width > MAX_IMAGE_SIDE
                or height > MAX_IMAGE_SIDE
                or width * height > MAX_IMAGE_PIXELS
            ):
                raise ValueError("Unsupported JPEG dimensions")
            candidate.verify()

        with Image.open(BytesIO(contents)) as decoded:
            if decoded.format != "JPEG" or getattr(decoded, "n_frames", 1) != 1:
                raise ValueError("The uploaded file is not a valid JPEG image")
            decoded.load()
            pixels = decoded.convert("RGB")
            output = BytesIO()
            pixels.save(output, format="PNG", optimize=True)
            return output.getvalue()
    except ValueError:
        raise
    except (UnidentifiedImageError, OSError, SyntaxError) as exc:
        raise ValueError("The uploaded file is not a valid JPEG image") from exc


def sanitize_journal_image(contents: bytes, content_type: str | None) -> bytes:
    """Validate the declared format and normalize journal screenshots to PNG."""
    if content_type == "image/png":
        if not contents.startswith(PNG_SIGNATURE):
            raise ValueError("The uploaded file does not match its PNG content type")
        return sanitize_png(contents)
    if content_type == "image/jpeg":
        if not contents.startswith(JPEG_SIGNATURE):
            raise ValueError("The uploaded file does not match its JPEG content type")
        return sanitize_jpeg_to_png(contents)
    raise ValueError("Only PNG and JPEG images are supported")


async def store_safe_png(upload: UploadFile, directory: Path) -> str:
    contents = await upload.read(MAX_IMAGE_BYTES + 1)
    if len(contents) > MAX_IMAGE_BYTES:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail="Image must be 5 MB or smaller",
        )
    try:
        sanitized = sanitize_png(contents)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc

    directory.mkdir(parents=True, exist_ok=True)
    filename = f"{uuid4().hex}.png"
    destination = directory / filename
    destination.write_bytes(sanitized)
    return filename


async def store_safe_journal_image(upload: UploadFile, directory: Path) -> str:
    """Store a validated PNG or JPEG screenshot as a metadata-free PNG."""
    contents = await upload.read(MAX_IMAGE_BYTES + 1)
    if len(contents) > MAX_IMAGE_BYTES:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail="Image must be 5 MB or smaller",
        )
    try:
        sanitized = sanitize_journal_image(contents, upload.content_type)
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
