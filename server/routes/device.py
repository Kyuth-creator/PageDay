from fastapi import APIRouter, HTTPException, Request, status
from pydantic import BaseModel

import storage

router = APIRouter()


class Device(BaseModel):
    code: str


@router.get("/device", response_model=Device)
def get_device(request: Request) -> Device:
    return Device(code=request.state.device_code)


@router.put("/device", response_model=Device)
def use_recovery_code(device: Device, request: Request) -> Device:
    code = device.code.strip().upper()
    if not storage.user_exists(code):
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="No library has that code. Check it and try again.",
        )
    request.state.device_code = code
    return Device(code=code)
