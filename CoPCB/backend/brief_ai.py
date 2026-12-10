"""Turns a one-line project idea into a question sheet for the Brief view.

Uses Claude when the `anthropic` package and credentials are available,
otherwise a small keyword-based sample generator so the UI still works.
Both return the same shape, so the front-end does not care which one ran.
"""
import json
import re

MODEL = "claude-opus-5-5"

SYSTEM = """You help university students who are new to electronics define a PCB project.
Given their idea, write the short question sheet needed before any circuit design can start.

Ask only questions whose answer changes the design: what it must do, power source,
voltages and currents, connectors, communication, size or environment limits.
Do not ask about manufacturing rules such as track width or drill size; those are
chosen for the student. Ask 4 to 7 questions, tailored to this particular idea.

For each question give 3 or 4 concrete options, the index of the option you would
recommend to a beginner, one sentence on why the answer matters, and one or two
plain-language sentences that teach the underlying concept."""

SCHEMA = {
    "type": "object",
    "properties": {
        "title": {"type": "string"},
        "intro": {"type": "string"},
        "questions": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "id": {"type": "string"},
                    "title": {"type": "string"},
                    "why": {"type": "string"},
                    "learn": {"type": "string"},
                    "options": {"type": "array", "items": {"type": "string"}},
                    "recommended": {"type": "integer"},
                    "multi": {"type": "boolean"},
                },
                "required": ["id", "title", "why", "learn", "options", "recommended", "multi"],
                "additionalProperties": False,
            },
        },
    },
    "required": ["title", "intro", "questions"],
    "additionalProperties": False,
}


def ask_claude(description):
    import anthropic

    client = anthropic.Anthropic(timeout=90.0)
    response = client.beta.messages.create(
        model=MODEL,
        max_tokens=16000,
        system=SYSTEM,
        messages=[{"role": "user", "content": f"Project idea: {description}"}],
        output_config={"effort": "medium", "format": {"type": "json_schema", "schema": SCHEMA}},
        # If the request is declined, let the API retry it on a fallback model.
        betas=["server-side-fallback-2026-07-01"],
        fallbacks="default",
    )
    if response.stop_reason != "end_turn":
        raise RuntimeError(f"Claude stopped early ({response.stop_reason})")
    return json.loads(next(b.text for b in response.content if b.type == "text"))


# ---------- sample generator ----------

def q(qid, title, why, learn, options, recommended=0, multi=False):
    return {"id": qid, "title": title, "why": why, "learn": learn,
            "options": options, "recommended": recommended, "multi": multi}


TOPICS = [
    (r"motor|robot|rover|servo|stepper|wheel|arm", "Motor controller", [
        q("motors", "What does the board drive?", "Sets the driver chip family.",
          "A motor driver is a set of electronic switches that let a small signal control a large current.",
          ["4 × brushed DC", "2 × stepper", "1 × brushless (BLDC)"]),
        q("current", "Continuous current per motor?", "Drives copper width, heat and connector rating.",
          "Look for the stall or rated current on the motor datasheet. More current means more heat.",
          ["Up to 1 A", "About 2 A", "5 A or more"], 1),
    ]),
    (r"sensor|weather|temperature|humidity|monitor|logger|iot|plant|soil", "Sensor node", [
        q("sense", "What do you want to measure?", "Chooses the sensors and their interface.",
          "Most small sensors talk over I2C, a two-wire bus that several chips can share.",
          ["Temperature and humidity", "Light", "Motion", "Soil moisture"], 0, True),
        q("report", "How should readings get out?", "Decides whether a radio is needed.",
          "Wi-Fi is easy but power hungry. Bluetooth Low Energy suits battery devices.",
          ["Wi-Fi", "Bluetooth Low Energy", "SD card", "USB only"], 1),
    ]),
    (r"led|light|lamp|display|matrix", "LED controller", [
        q("leds", "What kind of LEDs?", "Sets the driver and power budget.",
          "Addressable LEDs each contain a tiny chip, so one wire can set every colour.",
          ["Addressable RGB strip", "High-power white", "Small indicator matrix"]),
        q("count", "How many LEDs?", "Total current grows with the count.",
          "An RGB LED at full white can draw about 60 mA, so 100 of them need several amps.",
          ["Under 30", "30 to 150", "More than 150"], 0),
    ]),
    (r"audio|amplifier|speaker|sound|synth|guitar", "Audio board", [
        q("source", "Where does the audio come from?", "Chooses the input circuit.",
          "Line-level signals are weak voltages that need amplifying before they can move a speaker.",
          ["3.5 mm line in", "Bluetooth", "Microphone", "Instrument"]),
        q("power_out", "How loud?", "Sets amplifier class and supply.",
          "Class-D amplifiers switch very fast, which wastes little power as heat.",
          ["Headphones", "Small speaker (3 W)", "Bookshelf speaker (20 W)"], 1),
    ]),
]

COMMON = [
    q("supply", "How will it be powered?", "Decides the regulator and protection parts.",
      "Chips need a steady low voltage. A regulator makes it from whatever you plug in.",
      ["USB (5 V)", "Battery", "12 V adapter", "24 V supply"], 0),
    q("host", "How will you program or control it?", "Selects connectors and the microcontroller.",
      "USB lets you load code with just a cable, with no separate programmer.",
      ["USB-C", "Wi-Fi", "CAN bus", "Serial (UART) pins"], 0, True),
    q("skill", "How will it be assembled?", "Limits how small the parts can be.",
      "Tiny parts are cheap for a factory to place but hard to solder by hand.",
      ["Factory assembles it", "I will solder it by hand", "A mix of both"], 0),
]


def sample(description):
    text = description.lower()
    for pattern, name, questions in TOPICS:
        if re.search(rf"\b(?:{pattern})", text):
            return {"title": name, "intro": "A few questions before I propose a design.",
                    "questions": questions + COMMON}
    return {"title": "Your project", "intro": "A few questions before I propose a design.",
            "questions": [q("goal", "What is the board mainly for?", "Points to the core chip.",
                            "Most projects are built around one main chip; everything else supports it.",
                            ["Reading sensors", "Controlling things", "Supplying power", "Communicating"])] + COMMON}


def generate(description):
    try:
        return {"source": "claude", "sheet": ask_claude(description), "note": ""}
    except ImportError:
        note = "The anthropic package is not installed."
    except Exception as error:  # no credentials, offline, rate limit, ...
        note = f"Claude was not reachable ({type(error).__name__})."
        print("brief_ai:", error)
    return {"source": "sample", "sheet": sample(description), "note": note}
