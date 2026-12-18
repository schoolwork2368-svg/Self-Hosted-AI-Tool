import mss
from PIL import Image, ImageDraw
import io
import pyautogui
import threading

CURSOR_SIZE = 28

# Audio capture (optional - requires pyaudio)
try:
    import pyaudio
    AUDIO_AVAILABLE = True
except ImportError:
    AUDIO_AVAILABLE = False

_audio_stream = None
_audio_thread = None
_audio_buffer = None
_audio_lock = threading.Lock()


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


def capture_screen(quality: int = 80, scale: float = 1.0) -> bytes:
    with mss.mss() as sct:
        monitor = sct.monitors[1]
        sct_img = sct.grab(monitor)
        img = Image.frombytes("RGB", sct_img.size, sct_img.rgb)
        
        # Apply scaling if needed
        if scale != 1.0:
            new_width = int(img.width * scale)
            new_height = int(img.height * scale)
            img = img.resize((new_width, new_height), Image.LANCZOS)
        
        try:
            cx, cy = pyautogui.position()
            # Clamp cursor to monitor bounds
            cx = max(0, min(cx, monitor["width"] - 1))
            cy = max(0, min(cy, monitor["height"] - 1))
            # Scale cursor position
            cx = int(cx * scale)
            cy = int(cy * scale)
            overlay = ImageDraw.Draw(img)
            draw_cursor(overlay, cx, cy)
        except Exception:
            pass
        
        buf = io.BytesIO()
        img.save(buf, format="JPEG", quality=quality)
        return buf.getvalue()


def start_audio_capture(sample_rate: int = 44100, channels: int = 2, chunk_size: int = 1024):
    """Start capturing system audio in a background thread."""
    global _audio_stream, _audio_thread, _audio_buffer
    
    if not AUDIO_AVAILABLE:
        return False
    
    if _audio_stream is not None:
        return True
    
    _audio_buffer = []
    
    def audio_callback(in_data, frame_count, time_info, status):
        with _audio_lock:
            _audio_buffer.append(in_data)
            # Keep only last ~2 seconds of audio
            max_chunks = int(sample_rate * 2 / chunk_size)
            if len(_audio_buffer) > max_chunks:
                _audio_buffer = _audio_buffer[-max_chunks:]
        return (in_data, pyaudio.paContinue)
    
    try:
        p = pyaudio.PyAudio()
        
        # Try to find a loopback device for system audio
        device_index = None
        for i in range(p.get_device_count()):
            info = p.get_device_info_by_index(i)
            if any(keyword in info['name'].lower() for keyword in ['loopback', 'stereo mix', 'what u hear', 'monitor']):
                device_index = i
                break
        
        # Fallback to default input device
        if device_index is None:
            device_index = p.get_default_input_device_info()['index']
        
        _audio_stream = p.open(
            format=pyaudio.paInt16,
            channels=channels,
            rate=sample_rate,
            input=True,
            input_device_index=device_index,
            frames_per_buffer=chunk_size,
            stream_callback=audio_callback
        )
        
        _audio_stream.start_stream()
        return True
    except Exception as e:
        print(f"Audio capture failed: {e}")
        return False


def stop_audio_capture():
    """Stop audio capture."""
    global _audio_stream, _audio_thread, _audio_buffer
    
    if _audio_stream:
        try:
            _audio_stream.stop_stream()
            _audio_stream.close()
        except:
            pass
        _audio_stream = None
    
    _audio_buffer = None


def get_audio_chunk() -> bytes:
    """Get the latest audio chunk for streaming."""
    global _audio_buffer
    
    if not AUDIO_AVAILABLE or _audio_buffer is None:
        return None
    
    with _audio_lock:
        if _audio_buffer:
            # Return concatenated chunks (roughly 100ms worth)
            chunks = _audio_buffer[-5:]  # Last ~100ms at 44.1kHz
            _audio_buffer = _audio_buffer[-5:]  # Keep them for next call
            return b''.join(chunks)
    
    return None


def is_audio_available() -> bool:
    return AUDIO_AVAILABLE