"""Corporate actions that change the share count: bonuses, face-value splits, consolidations.

Source: NSE's corporate actions listing (subject lines such as "Bonus 1:1" or "Face Value Split
(Sub-Division) - From Rs 10/- Per Share To Rs 2/- Per Share"). Dividends and rights issues are not
used for price adjustment.
"""

import re

BONUS = re.compile(r"bonus\s+(\d+(?:\.\d+)?)\s*:\s*(\d+(?:\.\d+)?)", re.IGNORECASE)
FACE_VALUE = re.compile(
    r"from\s+r[se]\.?\s*(\d+(?:\.\d+)?).*?\bto\s+r[se]\.?\s*(\d+(?:\.\d+)?)", re.IGNORECASE
)


def parse_subject(subject: str) -> tuple[str, float] | None:
    """Returns (action_type, price_factor) for prices before the ex-date, or None if the action
    does not change the share count.

    Bonus a:b gives a new shares for every b held, so earlier prices scale by b / (a + b).
    A face-value change from X to Y scales earlier prices by Y / X (a consolidation gives Y > X).
    """
    if m := BONUS.search(subject):
        new, held = float(m.group(1)), float(m.group(2))
        return ("bonus", held / (new + held)) if new > 0 and held > 0 else None
    lowered = subject.lower()
    if any(k in lowered for k in ("split", "sub-division", "consolidat")):
        if m := FACE_VALUE.search(subject):
            before, after = float(m.group(1)), float(m.group(2))
            if before > 0 and after > 0 and before != after:
                return "split", after / before
    return None
