"""Sector and market-cap classification from NSE index constituent lists.

NSE's industry names are mapped to the onboarding sectors (SECTORS in
frontend/src/lib/profile/options.ts), so the feed can match what users picked. Industries with no
onboarding sector keep their NSE name.
"""

# NSE industry (index constituent files) -> onboarding sector
INDUSTRY_TO_SECTOR = {
    "Financial Services": "Banking and finance",
    "Information Technology": "IT services",
    "Healthcare": "Pharma and healthcare",
    "Fast Moving Consumer Goods": "FMCG",
    "Automobile and Auto Components": "Auto and ancillaries",
    "Power": "Energy and power",
    "Oil Gas & Consumable Fuels": "Energy and power",
    "Utilities": "Energy and power",
    "Metals & Mining": "Metals and mining",
    "Construction": "Infrastructure",
    "Construction Materials": "Infrastructure",
    "Realty": "Real estate",
    "Chemicals": "Chemicals",
    "Textiles": "Textiles",
    "Telecommunication": "Telecom and media",
    "Media Entertainment & Publication": "Telecom and media",
    "Capital Goods": "Capital goods",
}

# Index list file (nsearchives /content/indices/) -> market-cap bucket. First match wins.
CAP_INDEX_FILES = (
    ("ind_nifty100list.csv", "large"),
    ("ind_niftymidcap150list.csv", "mid"),
    ("ind_niftysmallcap250list.csv", "small"),
    ("ind_niftymicrocap250_list.csv", "micro"),
)
# Broadest list with an industry column (Nifty 500 + Microcap 250).
INDUSTRY_INDEX_FILE = "ind_niftytotalmarket_list.csv"

CAP_LABELS = {"large": "Large cap", "mid": "Mid cap", "small": "Small cap", "micro": "Micro cap"}
LABEL_TO_CAP = {v: k for k, v in CAP_LABELS.items()}


def sector_for(industry: str | None) -> str | None:
    if not industry:
        return None
    return INDUSTRY_TO_SECTOR.get(industry, industry)


def cap_from_label(label: str) -> str | None:
    """Accepts 'Large cap' (onboarding label) or 'large'."""
    return LABEL_TO_CAP.get(label) or (label if label in CAP_LABELS else None)
