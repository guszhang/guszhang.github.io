# CoPCB workspace (prototype)

A PCB design flow where a student and an agent work together. The web UI is for
understanding, deciding and small revisions; detailed editing happens in KiCad.

## Run

```powershell
python server.py
```

then open http://localhost:8765. Needs Python 3 and KiCad (tested with 10.0).

### AI-written question sheets (optional)

Without this, the Brief uses a built-in sample generator.

```powershell
pip install anthropic
```

Then sign in with `ant auth login`, or set the `ANTHROPIC_API_KEY` environment
variable, and restart the server. API use is billed to that account.

## What is real and what is mocked

| Real | Mocked (sample data) |
|---|---|
| KiCad board generation: footprints, nets, outline | Copper routing (drawn in the UI only) |
| KiCad design rule check, render, Gerber export | BOM prices and stock |
| Open in KiCad, and sync positions back | Schematic contents and electrical checks |
| Question sheet from Claude (when set up) | Chat replies (scripted) |
| | DC drop and thermal maps |
| | Manufacturer bids and ordering |

The Brief's answers do not yet change the design: later views always show the
quad motor controller example.

## Working principles

- **Approval gates:** the arrows move between stages; the tick and cross review
  them. Ticks go in order. A cross ("not ready") masks every later stage until it
  is ticked. Changing an approved stage clears it and the ticks after it.
  Ordering needs all ticks.
- **Locks:** a locked part cannot be moved or swapped, by you or the agent.
- **Point and ask:** drag a box on the board, then act on or ask about it.
- **Proposals:** the agent shows a change first; nothing happens until accepted.
- **KiCad is the engine:** if you edit the board in KiCad and the UI rebuilds
  it, your version is first copied to `kicad_output/quad-mc.edited-*.kicad_pcb`.

## Canvas controls

- Mouse wheel or pinch: zoom
- Right-drag (or middle-drag): pan
- `F` or **Fit**: recentre
- Click an item for its bubble; left-drag to move it; drag empty board to select

## Design path

Landing page → Brief → System → BOM & Budget → Schematic → Layout → Deliver & Evaluate → Manufacture

Layout sub-steps: place one repeated group → replicate it → local routing →
power polygons → remaining signals → copper pour and silkscreen.

## Files

- `server.py`: local web server and API
- `backend/kicad_build.py`: runs under KiCad's Python
- `backend/brief_ai.py`: question sheet generator
- `vendors/`: manufacturer profiles (add a file to join)
- `js/`: front-end; `views/` has one file per tab
