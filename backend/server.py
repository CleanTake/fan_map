"""FanMap's small, static API.

Run from this directory with: uvicorn server:app --port 3030 --reload
"""

import json as json_data
from pathlib import Path

from blacksheep import Application, get
from blacksheep.server.responses import json, not_found, redirect

app = Application()


CAMPUS_SERVICES = json_data.loads(
    (Path(__file__).resolve().parent.parent / "data" / "campus-services.json").read_text(encoding="utf-8")
)
ROUTES = CAMPUS_SERVICES["routes"]
STUDY_ROOMS = CAMPUS_SERVICES["studyRooms"]


@get("/api/routes")
async def routes():
    return json(ROUTES)


@get("/api/study_room/{study_id}")
async def study_room(study_id: str):
    booking_url = STUDY_ROOMS.get(study_id)
    if booking_url is None:
        return not_found()
    return redirect(booking_url)
