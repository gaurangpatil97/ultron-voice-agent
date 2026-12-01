from __future__ import annotations

import re

from fastapi import APIRouter, HTTPException
from fastapi.responses import FileResponse

from .. import config

router = APIRouter(prefix="/api/audio", tags=["audio"])

_SAFE_NAME = re.compile(r"^[a-f0-9]{32}\.wav$")  # matches uuid.uuid4().hex + ".wav"


@router.get("/{filename}")
def get_audio(filename: str) -> FileResponse:
    # Filenames are server-generated uuid4 hex + .wav; reject anything else
    # outright rather than resolving arbitrary paths under static/.
    if not _SAFE_NAME.match(filename):
        raise HTTPException(status_code=400, detail="Invalid filename.")

    path = config.GENERATED_AUDIO_DIR / filename
    if not path.is_file():
        raise HTTPException(status_code=404, detail="Audio not found.")

    return FileResponse(path, media_type="audio/wav")
