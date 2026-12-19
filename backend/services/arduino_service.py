import os
import re
import threading
import time
from collections import deque
from typing import Callable, Deque, Dict, Optional


class ArduinoSerialBridge:
    def __init__(self):
        self._thread = None
        self._stop_event = threading.Event()
        self._serial = None
        self._listeners = set()
        self.status = {
            "connected": False,
            "port": os.environ.get("ARDUINO_COM_PORT", ""),
            "baud_rate": int(os.environ.get("ARDUINO_BAUD_RATE", "9600")),
            "last_reading_at": None,
            "error": None,
        }
        self._lock = threading.Lock()
        self.last_reading = None

    def add_listener(self, callback: Callable[[dict], None]) -> None:
        self._listeners.add(callback)

    def remove_listener(self, callback: Callable[[dict], None]) -> None:
        self._listeners.discard(callback)

    def parse_line(self, line: str) -> Optional[Dict]:
        line = line.strip()
        if not line:
            return None

        pairs = re.findall(r"(?:^|[,;\\s])([XYZEMGxyzemg]+)\s*[=:]\s*(-?\d+(?:\.\d+)?)", line)
        if pairs:
            values = {}
            for key, value in pairs:
                key = key.upper()
                if key in ("X", "Y", "Z"):
                    values[key.lower()] = float(value)
                elif key == "EMG":
                    values["emg"] = float(value)
            if set(("x", "y", "z", "emg")).issubset(values):
                values["timestamp"] = time.time()
                values["acceleration_magnitude"] = (
                    values["x"] ** 2 + values["y"] ** 2 + values["z"] ** 2
                ) ** 0.5
                return values

        csv_values = [item.strip() for item in line.split(",")]
        if len(csv_values) in (4, 5):
            try:
                x, y, z, emg = (float(item) for item in csv_values[:4])
                reading = {
                    "x": x, "y": y, "z": z, "emg": emg,
                    "timestamp": time.time(),
                    "acceleration_magnitude": (x*x + y*y + z*z) ** 0.5,
                }
                if len(csv_values) == 5:
                    emg_status = csv_values[4].upper()
                    if emg_status in ("LOW", "MILD", "HIGH"):
                        reading["emg_status"] = emg_status
                return reading
            except ValueError:
                return None
        return None

    def start(self, port: str, baud_rate: int) -> Dict:
        if self._thread and self._thread.is_alive():
            if self.status["port"] == port and self.status["baud_rate"] == baud_rate:
                return self.status
            self.stop()

        try:
            import serial
        except ImportError:
            return {"connected": False, "error": "pyserial is not installed"}

        self.status.update({"port": port, "baud_rate": baud_rate, "error": None})
        self._stop_event.clear()

        def run():
            reconnect_delay = 2
            while not self._stop_event.is_set():
                try:
                    with serial.Serial(port, baud_rate, timeout=1) as ser:
                        self._serial = ser
                        self.status["connected"] = True
                        self.status["error"] = None
                        reconnect_delay = 2
                        while not self._stop_event.is_set():
                            raw = ser.readline()
                            if not raw:
                                continue
                            try:
                                line = raw.decode("utf-8", errors="replace")
                            except Exception:
                                continue
                            reading = self.parse_line(line)
                            if not reading:
                                self.status["error"] = "Invalid sensor line ignored"
                                continue
                            self.status["last_reading_at"] = time.time()
                            self.status["error"] = None
                            self.last_reading = reading
                            for callback in tuple(self._listeners):
                                try:
                                    callback(reading)
                                except Exception:
                                    pass
                except Exception as exc:
                    self.status["connected"] = False
                    error_text = str(exc)
                    if "permissionerror" in error_text.lower() or "access is denied" in error_text.lower():
                        self.status["error"] = (
                            f"Cannot access {port}. Close Arduino IDE Serial Monitor and any other "
                            f"serial terminal, then retry. Details: {error_text}"
                        )
                    else:
                        self.status["error"] = error_text
                    if self._stop_event.wait(reconnect_delay):
                        break
                    reconnect_delay = min(reconnect_delay * 2, 30)

        self._thread = threading.Thread(target=run, daemon=True)
        self._thread.start()
        return self.status

    def stop(self) -> Dict:
        self._stop_event.set()
        if self._serial:
            try:
                self._serial.close()
            except Exception:
                pass
        if self._thread and self._thread.is_alive():
            self._thread.join(timeout=2)
        self.status["connected"] = False
        return self.status


arduino_bridge = ArduinoSerialBridge()
