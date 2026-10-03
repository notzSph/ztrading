from __future__ import annotations

import ipaddress
import math
import threading
import time
from collections import OrderedDict
from dataclasses import dataclass
from typing import Callable, Iterable, Mapping

from starlette.responses import JSONResponse
from starlette.types import ASGIApp, Message, Receive, Scope, Send


class _RequestBodyTooLarge(BaseException):
    """Bypass framework Exception handlers so the outer limiter owns the 413."""


class RequestBodyLimitMiddleware:
    """Enforce exact-route body limits while the ASGI request is streamed."""

    def __init__(
        self,
        app: ASGIApp,
        *,
        route_limits: Mapping[tuple[str, str], int],
    ) -> None:
        self.app = app
        self.route_limits = {
            (method.upper(), path): max_body_bytes
            for (method, path), max_body_bytes in route_limits.items()
        }
        if any(limit < 1 for limit in self.route_limits.values()):
            raise ValueError("Request body limits must be positive")

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        limit = self.route_limits.get((scope.get("method", "").upper(), scope.get("path", "")))
        if limit is None:
            await self.app(scope, receive, send)
            return

        content_lengths = [
            value for name, value in scope.get("headers", []) if name.lower() == b"content-length"
        ]
        if content_lengths:
            try:
                if len(content_lengths) != 1 or not content_lengths[0].isdigit():
                    raise ValueError
                declared_size = int(content_lengths[0])
            except (TypeError, ValueError):
                await self._reject(scope, receive, send)
                return
            if declared_size > limit:
                await self._reject(scope, receive, send)
                return

        consumed = 0
        response_started = False

        async def limited_receive() -> Message:
            nonlocal consumed
            message = await receive()
            if message["type"] == "http.request":
                consumed += len(message.get("body", b""))
                if consumed > limit:
                    raise _RequestBodyTooLarge
            return message

        async def tracked_send(message: Message) -> None:
            nonlocal response_started
            if message["type"] == "http.response.start":
                response_started = True
            await send(message)

        try:
            await self.app(scope, limited_receive, tracked_send)
        except _RequestBodyTooLarge:
            if response_started:
                raise RuntimeError("Request body limit exceeded after response start")
            await self._reject(scope, receive, send)

    @staticmethod
    async def _reject(scope: Scope, receive: Receive, send: Send) -> None:
        response = JSONResponse(
            status_code=413,
            content={"detail": "Request body is too large"},
        )
        await response(scope, receive, send)


@dataclass(frozen=True)
class RateLimit:
    requests: int
    window_seconds: int


@dataclass
class _RateWindow:
    started_at: float
    count: int
    window_seconds: int


class SensitiveAuthRateLimitMiddleware:
    """Bounded fixed-window rate limiter for sensitive auth endpoints.

    State is local to one API process. Multi-worker deployments must enforce a
    shared limit at a trusted edge or add durable shared storage before treating
    these limits as a global request budget.
    """

    def __init__(
        self,
        app: ASGIApp,
        *,
        path_limits: Mapping[str, RateLimit],
        max_keys: int,
        trusted_proxy_cidrs: Iterable[str] = (),
        clock: Callable[[], float] = time.monotonic,
    ) -> None:
        if max_keys < 1:
            raise ValueError("Rate-limit storage bound must be positive")
        if any(limit.requests < 1 or limit.window_seconds < 1 for limit in path_limits.values()):
            raise ValueError("Rate-limit settings must be positive")
        self.app = app
        self.path_limits = dict(path_limits)
        self.max_keys = max_keys
        self.trusted_proxy_networks = tuple(
            ipaddress.ip_network(value, strict=False) for value in trusted_proxy_cidrs
        )
        self.clock = clock
        self._windows: OrderedDict[tuple[str, str], _RateWindow] = OrderedDict()
        self._lock = threading.Lock()

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http" or scope.get("method", "").upper() != "POST":
            await self.app(scope, receive, send)
            return
        path = scope.get("path", "")
        limit = self.path_limits.get(path)
        if limit is None:
            await self.app(scope, receive, send)
            return

        key = (path, self._client_key(scope))
        storage_full = False
        with self._lock:
            now = self.clock()
            window = self._windows.get(key)
            if window is not None and now - window.started_at >= window.window_seconds:
                del self._windows[key]
                window = None

            if window is None:
                if len(self._windows) >= self.max_keys:
                    self._remove_expired(now)
                if len(self._windows) >= self.max_keys:
                    storage_full = True
                    retry_after = self._storage_retry_after(now)
                else:
                    self._windows[key] = _RateWindow(
                        started_at=now,
                        count=1,
                        window_seconds=limit.window_seconds,
                    )
                    retry_after = 0
            elif window.count >= limit.requests:
                retry_after = self._retry_after(window, now)
                self._windows.move_to_end(key)
            else:
                window.count += 1
                retry_after = 0
                self._windows.move_to_end(key)

        if retry_after:
            detail = "Too many authentication attempts"
            if storage_full:
                detail = "Authentication rate limiter is temporarily at capacity"
            response = JSONResponse(
                status_code=429,
                content={"detail": detail},
                headers={"Retry-After": str(retry_after)},
            )
            await response(scope, receive, send)
            return

        await self.app(scope, receive, send)

    def _remove_expired(self, now: float) -> None:
        expired = [
            key
            for key, window in self._windows.items()
            if now - window.started_at >= window.window_seconds
        ]
        for key in expired:
            del self._windows[key]

    def _storage_retry_after(self, now: float) -> int:
        if not self._windows:
            return 1
        return min(self._retry_after(window, now) for window in self._windows.values())

    @staticmethod
    def _retry_after(window: _RateWindow, now: float) -> int:
        remaining = window.window_seconds - (now - window.started_at)
        return max(1, math.ceil(remaining))

    def _client_key(self, scope: Scope) -> str:
        client = scope.get("client")
        peer = str(client[0]) if client else "unknown"
        try:
            peer_ip = ipaddress.ip_address(peer)
        except ValueError:
            return peer

        if not self._is_trusted_proxy(peer_ip):
            return str(peer_ip)

        forwarded_values = [
            value for name, value in scope.get("headers", []) if name.lower() == b"x-forwarded-for"
        ]
        if len(forwarded_values) != 1 or len(forwarded_values[0]) > 2048:
            return str(peer_ip)
        try:
            parts = [item.strip() for item in forwarded_values[0].decode("ascii").split(",")]
            if not parts or len(parts) > 20 or any(not item or "%" in item for item in parts):
                return str(peer_ip)
            forwarded = [ipaddress.ip_address(item) for item in parts]
        except (UnicodeDecodeError, ValueError):
            return str(peer_ip)

        address = peer_ip
        for candidate in reversed(forwarded):
            if not self._is_trusted_proxy(address):
                break
            address = candidate
        return str(address)

    def _is_trusted_proxy(self, address: ipaddress.IPv4Address | ipaddress.IPv6Address) -> bool:
        return any(address in network for network in self.trusted_proxy_networks)
