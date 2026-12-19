from fastapi import APIRouter, File, Form, UploadFile

from app.models.schemas import ParsedDocumentResult
from app.services.document_parser import parse_uploaded_files

router = APIRouter(prefix="/api/documents", tags=["documents"])


@router.post("/parse", response_model=ParsedDocumentResult)
async def parse_documents(
    files: list[UploadFile] = File(default=[]),
    pasted_text: str = Form(default=""),
):
    loaded_files: list[tuple[str, bytes]] = []
    for f in files:
        content = await f.read()
        loaded_files.append((f.filename or "document.txt", content))

    return parse_uploaded_files(loaded_files, pasted_text)
