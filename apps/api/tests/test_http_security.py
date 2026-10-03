from __future__ import annotations

import asyncio
import json
import threading
import unittest
from concurrent.futures import ThreadPoolExecutor

from fastapi import FastAPI

from app.core.http_security import (
    RateLimit,
    RequestBodyLimitMiddleware,
    SensitiveAuthRateLimitMiddleware,
)


async def ok_app(scope, receive, send):
    while True:
        message = await receive()
        if message["type"] != "http.request" or not message.get("more_body", False):
            break
    await send({"type": "http.response.start", "status": 200, "headers": []})
    await send({"type": "http.response.body", "body": b"ok"})


def invoke(app, *, path="/target", body_chunks=(b"",), headers=(), client="192.0.2.10"):
    messages = iter(
        {
            "type": "http.request",
            "body": chunk,
            "more_body": index < len(body_chunks) - 1,
        }
        for index, chunk in enumerate(body_chunks)
    )
    sent: list[dict] = []

    async def receive():
        return next(messages)

    async def send(message):
        sent.append(message)

    scope = {
        "type": "http",
        "http_version": "1.1",
        "method": "POST",
        "scheme": "http",
        "path": path,
        "raw_path": path.encode(),
        "query_string": b"",
        "headers": list(headers),
        "client": (client, 12345),
        "server": ("testserver", 80),
    }
    asyncio.run(app(scope, receive, send))
    status = next(message["status"] for message in sent if message["type"] == "http.response.start")
    response_headers = dict(
        next(message["headers"] for message in sent if message["type"] == "http.response.start")
    )
    return status, response_headers, sent


class RequestBodyLimitTests(unittest.TestCase):
    def middleware(self, limit=6):
        return RequestBodyLimitMiddleware(
            ok_app,
            route_limits={("POST", "/target"): limit},
        )

    def test_streamed_overflow_without_content_length_is_413(self):
        status, _, _ = invoke(self.middleware(), body_chunks=(b"1234", b"5678"))
        self.assertEqual(status, 413)

    def test_exact_streamed_limit_is_allowed(self):
        status, _, _ = invoke(self.middleware(), body_chunks=(b"123", b"456"))
        self.assertEqual(status, 200)

    def test_invalid_duplicate_and_oversized_content_lengths_are_413(self):
        cases = (
            ((b"content-length", b"invalid"),),
            ((b"content-length", b"-1"),),
            ((b"content-length", b"+1"),),
            ((b"content-length", b" 1"),),
            ((b"content-length", b"7"),),
            ((b"content-length", b"1"), (b"content-length", b"1")),
        )
        for headers in cases:
            with self.subTest(headers=headers):
                status, _, _ = invoke(self.middleware(), headers=headers)
                self.assertEqual(status, 413)

    def test_real_fastapi_body_parser_preserves_stream_overflow_413(self):
        api = FastAPI()

        @api.post("/target")
        async def target(payload: dict):
            return payload

        limited = RequestBodyLimitMiddleware(
            api,
            route_limits={("POST", "/target"): 8},
        )
        body = json.dumps({"value": "too long"}).encode()
        status, _, _ = invoke(limited, body_chunks=(body[:5], body[5:]))
        self.assertEqual(status, 413)


class SensitiveAuthRateLimitTests(unittest.TestCase):
    def make_limiter(self, clock, *, requests=2, window=10, max_keys=10, trusted=()):
        return SensitiveAuthRateLimitMiddleware(
            ok_app,
            path_limits={"/target": RateLimit(requests, window)},
            max_keys=max_keys,
            trusted_proxy_cidrs=trusted,
            clock=lambda: clock[0],
        )

    def test_limit_retry_after_and_window_reset(self):
        clock = [100.0]
        limiter = self.make_limiter(clock)
        self.assertEqual(invoke(limiter)[0], 200)
        self.assertEqual(invoke(limiter)[0], 200)
        status, headers, _ = invoke(limiter)
        self.assertEqual(status, 429)
        self.assertEqual(headers[b"retry-after"], b"10")
        self.assertTrue(headers[b"retry-after"].decode().isdigit())

        clock[0] = 110.0
        self.assertEqual(invoke(limiter)[0], 200)

    def test_spoofed_forwarded_header_is_ignored_by_default(self):
        clock = [0.0]
        limiter = self.make_limiter(clock, requests=1)
        first = invoke(limiter, headers=((b"x-forwarded-for", b"198.51.100.1"),))
        second = invoke(limiter, headers=((b"x-forwarded-for", b"198.51.100.2"),))
        self.assertEqual(first[0], 200)
        self.assertEqual(second[0], 429)

    def test_trusted_proxy_uses_rightmost_untrusted_address(self):
        clock = [0.0]
        limiter = self.make_limiter(clock, requests=1, trusted=("10.0.0.0/8",))
        headers = ((b"x-forwarded-for", b"198.51.100.8, 203.0.113.7, 10.2.3.4"),)
        self.assertEqual(invoke(limiter, headers=headers, client="10.1.2.3")[0], 200)
        changed_spoofed_left = ((b"x-forwarded-for", b"198.51.100.9, 203.0.113.7, 10.2.3.4"),)
        self.assertEqual(invoke(limiter, headers=changed_spoofed_left, client="10.1.2.3")[0], 429)

    def test_storage_is_bounded_and_fails_closed_until_expiry(self):
        clock = [0.0]
        limiter = self.make_limiter(clock, requests=2, window=10, max_keys=1)
        self.assertEqual(invoke(limiter, client="192.0.2.1")[0], 200)
        status, headers, _ = invoke(limiter, client="192.0.2.2")
        self.assertEqual(status, 429)
        self.assertEqual(len(limiter._windows), 1)
        self.assertEqual(headers[b"retry-after"], b"10")

        clock[0] = 10.0
        self.assertEqual(invoke(limiter, client="192.0.2.2")[0], 200)
        self.assertEqual(len(limiter._windows), 1)

    def test_concurrent_attempts_do_not_exceed_limit(self):
        clock = [0.0]
        limiter = self.make_limiter(clock, requests=5)
        barrier = threading.Barrier(20)

        def attempt(_):
            barrier.wait()
            return invoke(limiter)[0]

        with ThreadPoolExecutor(max_workers=20) as executor:
            statuses = list(executor.map(attempt, range(20)))
        self.assertEqual(statuses.count(200), 5)
        self.assertEqual(statuses.count(429), 15)


if __name__ == "__main__":
    unittest.main()
