"""Runs under KiCad's bundled Python (it needs the pcbnew module).

    python kicad_build.py build <board.kicad_pcb>   # placement JSON on stdin
    python kicad_build.py read  <board.kicad_pcb>   # prints placement JSON

Creates footprints, nets, outline and mounting holes. It does not route copper.
UI coordinates are 0.1 mm units with the origin at the board's top-left corner.
"""
import json
import os
import sys

import pcbnew

LIBS = os.environ.get("KICAD_FOOTPRINT_DIR") or os.path.join(
    os.path.dirname(os.path.dirname(sys.executable)), "share", "kicad", "footprints")
ORIGIN = (50.0, 50.0)          # where the board's top-left sits on the sheet, mm
BOARD = (100.0, 70.0)

# ref -> (library, footprint, value, rotation, {pad: net})
FIXED = {
    "J1": ("TerminalBlock_Phoenix", "TerminalBlock_Phoenix_MKDS-1,5-2-5.08_1x02_P5.08mm_Horizontal", "24V IN", 90, {"1": "+24V", "2": "GND"}),
    "U2": ("Package_TO_SOT_SMD", "SOT-23-6", "TPS54202", 0, {"1": "GND", "2": "SW", "3": "+24V", "5": "+24V"}),
    "L1": ("Inductor_SMD", "L_Bourns_SRN6045TA", "15uH", 0, {"1": "SW", "2": "+5V"}),
    "C3": ("Capacitor_SMD", "C_0805_2012Metric", "22uF", 0, {"1": "+5V", "2": "GND"}),
    "U3": ("Package_TO_SOT_SMD", "SOT-223-3_TabPin2", "AMS1117-3.3", 0, {"1": "GND", "2": "+3V3", "3": "+5V"}),
    "U1": ("Package_QFP", "LQFP-48_7x7mm_P0.5mm", "STM32G431CBT6", 0, {}),
    "J2": ("Connector_USB", "USB_C_Receptacle_HRO_TYPE-C-31-M-12", "USB-C", 180, {"A1": "GND", "A12": "GND", "B1": "GND", "B12": "GND", "A4": "VBUS", "A9": "VBUS", "B4": "VBUS", "B9": "VBUS", "SH": "GND"}),
    "U4": ("Package_SO", "SOIC-8_3.9x4.9mm_P1.27mm", "SN65HVD230", 0, {"2": "GND", "3": "+3V3", "6": "CANL", "7": "CANH"}),
    "J3": ("Connector_JST", "JST_XH_B3B-XH-A_1x03_P2.50mm_Vertical", "CAN", 90, {"1": "CANH", "2": "CANL", "3": "GND"}),
}


def channel(i):
    """The four motor channels share one definition; only refs and net names differ."""
    m = f"M{i + 1}"
    return {
        f"U{5 + i}": ("Package_SO", "HSOP-8-1EP_3.9x4.9mm_P1.27mm_EP2.41x3.1mm", "DRV8871", 0,
                      {"1": "GND", "2": f"{m}_IN2", "3": f"{m}_IN1", "4": f"{m}_ILIM", "5": "+24V",
                       "6": f"{m}_OUT1", "7": "GND", "8": f"{m}_OUT2", "9": "GND"}),
        f"C{10 + i * 2}": ("Capacitor_SMD", "CP_Elec_6.3x7.7", "100uF 50V", 90, {"1": "+24V", "2": "GND"}),
        f"C{11 + i * 2}": ("Capacitor_SMD", "C_0603_1608Metric", "100nF", 90, {"1": "+24V", "2": "GND"}),
        f"R{10 + i}": ("Resistor_SMD", "R_0603_1608Metric", "32.4k", 90, {"1": f"{m}_ILIM", "2": "GND"}),
        f"J{4 + i}": ("TerminalBlock_Phoenix", "TerminalBlock_Phoenix_MKDS-1,5-2-5.08_1x02_P5.08mm_Horizontal",
                      f"Motor {i + 1}", 0, {"1": f"{m}_OUT1", "2": f"{m}_OUT2"}),
    }


def library():
    parts = dict(FIXED)
    for i in range(4):
        parts.update(channel(i))
    return parts


def pad_centre(fp):
    """Footprint origins differ (pin 1 vs centre), so align by the pads' extent."""
    xs = [p.GetPosition().x for p in fp.Pads()]
    ys = [p.GetPosition().y for p in fp.Pads()]
    return (min(xs) + max(xs)) // 2, (min(ys) + max(ys)) // 2


def build(path, placement):
    board = pcbnew.NewBoard(path)
    nets = {}
    specs = library()

    def net(name):
        if name not in nets:
            nets[name] = pcbnew.NETINFO_ITEM(board, name)
            board.Add(nets[name])
        return nets[name]

    placed = 0
    for part in placement:
        ref = part["ref"]
        if ref not in specs:
            continue
        lib, name, value, rotation, pads = specs[ref]
        fp = pcbnew.FootprintLoad(os.path.join(LIBS, lib + ".pretty"), name)
        if fp is None:
            raise RuntimeError(f"Footprint not found: {lib}:{name}")
        fp.SetReference(ref)
        fp.SetValue(value)
        board.Add(fp)
        fp.SetOrientationDegrees(rotation)
        target = pcbnew.VECTOR2I_MM(ORIGIN[0] + part["x"] / 10, ORIGIN[1] + part["y"] / 10)
        cx, cy = pad_centre(fp)
        pos = fp.GetPosition()
        fp.SetPosition(pcbnew.VECTOR2I(pos.x + target.x - cx, pos.y + target.y - cy))
        for pad in fp.Pads():
            if pad.GetNumber() in pads:
                pad.SetNet(net(pads[pad.GetNumber()]))
        fp.SetLocked(bool(part.get("locked")))
        placed += 1

    outline = pcbnew.PCB_SHAPE(board)
    outline.SetShape(pcbnew.SHAPE_T_RECT)
    outline.SetStart(pcbnew.VECTOR2I_MM(*ORIGIN))
    outline.SetEnd(pcbnew.VECTOR2I_MM(ORIGIN[0] + BOARD[0], ORIGIN[1] + BOARD[1]))
    outline.SetLayer(pcbnew.Edge_Cuts)
    outline.SetWidth(pcbnew.FromMM(0.1))
    board.Add(outline)

    for n, (x, y) in enumerate([(2.5, 2.5), (97.5, 2.5), (2.5, 67.5), (97.5, 67.5)], 1):
        hole = pcbnew.FootprintLoad(os.path.join(LIBS, "MountingHole.pretty"), "MountingHole_2.2mm_M2")
        hole.SetReference(f"H{n}")
        hole.Reference().SetVisible(False)
        board.Add(hole)
        hole.SetPosition(pcbnew.VECTOR2I_MM(ORIGIN[0] + x, ORIGIN[1] + y))

    pcbnew.SaveBoard(path, board)
    return {"placed": placed, "nets": len(nets)}


def read(path):
    board = pcbnew.LoadBoard(path)
    specs = library()
    out = []
    for fp in board.GetFootprints():
        ref = fp.GetReference()
        if ref not in specs:
            continue
        cx, cy = pad_centre(fp)
        out.append({"ref": ref,
                    "x": round((pcbnew.ToMM(cx) - ORIGIN[0]) * 10),
                    "y": round((pcbnew.ToMM(cy) - ORIGIN[1]) * 10),
                    "locked": fp.IsLocked()})
    return {"parts": out}


if __name__ == "__main__":
    mode, target_path = sys.argv[1], sys.argv[2]
    result = build(target_path, json.load(sys.stdin)) if mode == "build" else read(target_path)
    # KiCad may print warnings of its own, so mark the line that carries the result.
    print("RESULT " + json.dumps(result))
