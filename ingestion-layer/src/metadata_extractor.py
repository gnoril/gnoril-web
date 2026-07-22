import logging
import os
import uuid
import fitz  # PyMuPDF
import ebooklib
from ebooklib import epub

logger = logging.getLogger(__name__)

UPLOADS_ROOT = "/app/uploads"


def _save_cover_bytes(user_id: str, data: bytes, ext: str = "jpg") -> str:
    """Save cover image bytes under /app/uploads/<user_id>/ and return its /uploads/... URL."""
    safe_user = os.path.basename(user_id) or "default"
    user_dir = os.path.join(UPLOADS_ROOT, safe_user)
    os.makedirs(user_dir, exist_ok=True)
    filename = f"cover_{uuid.uuid4().hex}.{ext}"
    out_path = os.path.join(user_dir, filename)
    with open(out_path, "wb") as f:
        f.write(data)
    return f"/uploads/{safe_user}/{filename}"


def extract_pdf_metadata(file_path: str, user_id: str) -> dict:
    """Extract title, author, and page-1 cover JPEG from a PDF."""
    result = {"title": "", "author": "", "cover_url": ""}
    doc = fitz.open(file_path)
    try:
        meta = doc.metadata or {}
        result["title"] = (meta.get("title") or "").strip()
        result["author"] = (meta.get("author") or "").strip()

        if len(doc) > 0:
            pix = doc[0].get_pixmap(dpi=120)
            img_bytes = pix.tobytes("jpeg")
            result["cover_url"] = _save_cover_bytes(user_id, img_bytes, "jpg")
    finally:
        doc.close()
    return result


def extract_epub_metadata(file_path: str, user_id: str) -> dict:
    """Extract title, author, and cover image from an EPUB."""
    result = {"title": "", "author": "", "cover_url": ""}
    book = epub.read_epub(file_path, {"ignore_ncx": True})

    titles = book.get_metadata("DC", "title")
    if titles and titles[0] and titles[0][0]:
        result["title"] = str(titles[0][0]).strip()

    creators = book.get_metadata("DC", "creator")
    if creators and creators[0] and creators[0][0]:
        result["author"] = str(creators[0][0]).strip()

    cover_bytes = None
    cover_ext = "jpg"

    # 1. Explicit ITEM_COVER
    for item in book.get_items_of_type(ebooklib.ITEM_COVER):
        cover_bytes = item.get_content()
        name = (item.get_name() or "").lower()
        if name.endswith(".png"):
            cover_ext = "png"
        elif name.endswith(".webp"):
            cover_ext = "webp"
        break

    # 2. Fallback: ITEM_IMAGE with 'cover' in id or filename
    if not cover_bytes:
        for item in book.get_items_of_type(ebooklib.ITEM_IMAGE):
            item_id = (item.get_id() or "").lower()
            item_name = (item.get_name() or "").lower()
            if "cover" in item_id or "cover" in item_name:
                cover_bytes = item.get_content()
                if item_name.endswith(".png"):
                    cover_ext = "png"
                elif item_name.endswith(".webp"):
                    cover_ext = "webp"
                break

    if cover_bytes:
        result["cover_url"] = _save_cover_bytes(user_id, cover_bytes, cover_ext)

    return result


def extract_book_metadata(file_url: str, user_id: str) -> dict:
    """Resolve /uploads/... URL to /app/uploads/... and extract book metadata & cover."""
    rel = file_url.lstrip("/")
    if not rel.startswith("uploads/"):
        raise ValueError("file_url must start with /uploads/")

    file_path = os.path.realpath(os.path.join("/app", rel))
    uploads_real = os.path.realpath(UPLOADS_ROOT)
    if not file_path.startswith(uploads_real + os.sep) or not os.path.isfile(file_path):
        raise FileNotFoundError(f"File not found: {file_url}")

    if file_path.lower().endswith(".pdf"):
        return extract_pdf_metadata(file_path, user_id)
    if file_path.lower().endswith(".epub"):
        return extract_epub_metadata(file_path, user_id)
    return {"title": "", "author": "", "cover_url": ""}
