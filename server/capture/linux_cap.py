import mss
from PIL import Image, ImageDraw
import io
import pyautogui

CURSOR_SIZE = 28


def draw_cursor(draw, x, y, size=CURSOR_SIZE):
    """Draw a mouse cursor arrow at (x, y). Hotspot is at the tip."""
    pts = [
        (x, y),
        (x - 3, y - 7),
        (x - size + 4, y - size + 7),
        (x - size + 8, y - size + 4),
        (x - 7, y - 3),
        (x - 6, y),
    ]
    # Shadow
    shadow = [(px + 2, py + 2) for px, py in pts]
    draw.polygon(shadow, fill=(0, 0, 0, 140))
    # Cursor body
    draw.polygon(pts, fill=(255, 255, 255), outline=(0, 0, 0), width=2)


def capture_screen(quality: int = 80) -> bytes:
    with mss.mss() as sct:
        monitor = sct.monitors[1]
        sct_img = sct.grab(monitor)
        img = Image.frombytes("RGB", sct_img.size, sct_img.rgb)
        try:
            cx, cy = pyautogui.position()
            # Clamp cursor to monitor bounds
            cx = max(0, min(cx, monitor["width"] - 1))
            cy = max(0, min(cy, monitor["height"] - 1))
            overlay = ImageDraw.Draw(img)
            draw_cursor(overlay, cx, cy)
        except Exception:
            pass
        buf = io.BytesIO()
        img.save(buf, format="JPEG", quality=quality)
        return buf.getvalue()
