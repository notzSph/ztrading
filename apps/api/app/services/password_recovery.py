"""Password-reset delivery boundary.

No production delivery provider is implemented in this repository. The default
therefore fails closed; tests may override the FastAPI dependency with the
explicit in-memory implementation below.
"""

from __future__ import annotations

from dataclasses import dataclass, field
import os
from typing import Protocol


class PasswordResetDeliveryUnavailable(RuntimeError):
    """Raised when a reset secret cannot be delivered safely."""


class PasswordResetDelivery(Protocol):
    def ensure_available(self) -> None:
        """Raise when delivery is not configured and ready."""

    def deliver(self, *, email: str, token: str) -> None:
        """Deliver the raw token without logging or persisting it."""


@dataclass(frozen=True)
class UnavailablePasswordResetDelivery:
    provider: str

    def ensure_available(self) -> None:
        raise PasswordResetDeliveryUnavailable("password reset delivery is unavailable")

    def deliver(self, *, email: str, token: str) -> None:
        self.ensure_available()


@dataclass
class InMemoryPasswordResetDelivery:
    """Test-only delivery override; never selected from application config."""

    deliveries: list[tuple[str, str]] = field(default_factory=list)

    def ensure_available(self) -> None:
        return None

    def deliver(self, *, email: str, token: str) -> None:
        self.deliveries.append((email, token))


def get_password_reset_delivery() -> PasswordResetDelivery:
    # A real provider must be implemented explicitly before changing this
    # factory. Unknown values remain unavailable rather than silently falling
    # back to console output, fake email, or an external call.
    provider = os.getenv("PASSWORD_RESET_DELIVERY_PROVIDER", "none").strip().lower()
    return UnavailablePasswordResetDelivery(provider)
