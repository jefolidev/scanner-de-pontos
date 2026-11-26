"""Replaceable contract for a future local-only opaque QR lookup source."""

from __future__ import annotations

from typing import Protocol, TypedDict


class QrMetadata(TypedDict, total=False):
    student_name: str
    inscription: str
    proof_label: str


class QrMetadataSource(Protocol):
    def resolve(self, opaque_scitus_id: str) -> QrMetadata | None:
        """Resolve an opaque QR token from an authorized local source only."""
