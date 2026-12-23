"""Supplier-fact-only SEO profile v2."""

import html
import json
import re
from pathlib import Path
from bs4 import BeautifulSoup

from .keywords import COLOUR_KEYWORDS, GARMENT_KEYWORDS, GARMENT_MAPPINGS, STYLE_KEYWORDS
from .v2_rules import V2_RULES, WOO_CATEGORIES

SKU_RE = re.compile(r"\b(?:[SW]\d{2}[A-Z]{1,4}\d{2,}[A-Z]*|ST(?:SK)?\d+)(?:-[A-Z0-9]+)*\b", re.I)
COLOUR_MAP = json.loads(Path(__file__).with_name("colour_map.json").read_text(encoding="utf-8"))
V2_COLOURS = {*COLOUR_KEYWORDS, "ice blue", "deep blue", "royal blue", "french navy",
              "sage", "taupe", "tobacco", "oxblood", "gunmetal", "ivory", "orange", "purple",
              "yellow", "cobalt", "chocolate", "light green", "light pink", "light grey"}
INTERNAL_CODE = re.compile(r"\bST[A-Z]{1,8}\d+[A-Z]*(?:-[A-Z0-9]+)*\b", re.I)
CATALOGUE_CATEGORY = {
    **dict.fromkeys((60, 61, 73, 106, 107, 596, 609, 610, 656, 720, 721, 826), "Coats"),
    **dict.fromkeys((253, 266, 413, 425, 619), "Casual"),
}
SPECIAL_CATEGORY = {"liberty_business": "Business Shirts", "lazio": "Suits Jackets", "millis": "Casual Shirts"}
VERIFIED_TITLE_CLASHES = {
    "liberty casual striped summer shirt - green": {"S25HCC10", "S25HCC8"},
    "brunswick 120 cotton stretch chino - beige": {"STHH120B-27", "STHH120B-25"},
    "490 cotton stretch slim chino - beige": {"STDH490SC-05", "STDH490SC-27"},
}
FIBRES = r"wool|cotton|linen|polyester|silk|nylon|spandex|elastane|viscose|rayon|cashmere|acrylic|polyamide|hemp|modal|lyocell|bamboo|leather|merino|alpaca|acetate|rubber"
FABRIC_PART = rf"\b\d+(?:\.\d+)?\s*%\s*(?:(?:australian|italian|egyptian|organic|recycled|virgin|fine|superfine|merino)[ \t]+){{0,3}}(?:{FIBRES})\b"
FABRIC_RE = re.compile(rf"{FABRIC_PART}(?:\s*[/,+&-]?\s*{FABRIC_PART})*", re.I)
V2_GARMENT_WORDS = GARMENT_KEYWORDS + [
    "polo", "chino", "shorts", "jeans", "tee", "t-shirt", "socks",
    "tie", "bow tie", "pocket square", "belt", "loafer", "boot",
    "sneaker", "trainer", "blazer", "shoes", "trouser", "suit trouser", "suit trousers", "suit pants",
]


def _words(text):
    return re.findall(r"[A-Za-z][A-Za-z-]*", text or "")


def _extract(text, choices):
    low = (text or "").lower()
    for item in sorted(choices, key=len, reverse=True):
        if item.lower() in low:
            return item.title()
    return ""


def detect_family(product_type, title, tags=""):
    text = f"{product_type} {title}".lower()
    legwear = re.search(r"\b(?:trousers?|pants)\b", text)
    if "short sleeve" in text and "shirt" in text:
        return "casual", "matched short sleeve shirt keyword combination", False
    rules = (
        ("kids", ("kids", "children", "boys", "girls")),
        ("wedding", ("wedding", "groom", "ceremony")),
        ("shoes", ("shoe", "loafer", "trainer", "sneaker", "boot")),
        ("accessory", ("tie", "bow tie", "pocket square", "belt", "sock", "cufflink")),
        ("sports_coats", ("sports coat", "sport coat", "sports jacket", "sports blazer")),
        ("casual", ("t-shirt", "tee", "shorts", "jean", "sweatshirt", "cardigan", "hoodie")),
        ("formal", ("suit", "waistcoat", "overcoat", "tuxedo", "blazer")),
        ("business_casual", ("shirt", "chino", "trouser", "pants", "polo")),
    )
    matches = [family for family, terms in rules
               if any(re.search(rf"\b{re.escape(term)}s?\b", text) for term in terms)]
    if ("accessory" in matches or re.search(r"\bgifts?\b", text)
            or not re.search(r"\b(?:suits?|jackets?|waistcoats?|outfits?)\b", text)):
        matches = [family for family in matches if family != "wedding"]
    for family in ("kids", "wedding", "sports_coats", "shoes", "accessory", "casual"):
        if family in matches:
            return family, f"matched {family} keywords in product type/title", False
    if legwear:
        family = "formal" if re.search(r"\bsuits?\b", text) else "business_casual"
        return family, "matched suit legwear" if family == "formal" else "matched standalone legwear", False
    family = matches[0] if len(matches) == 1 else "uncategorized"
    why = f"matched {family} keywords in product type/title" if family != "uncategorized" else "no unique family keyword match"
    return family, why, len(matches) != 1


def _truncate_words(text, limit):
    words = text.split()
    while words and len(" ".join(words)) > limit:
        words.pop()
    return " ".join(words).rstrip(" ,:-")


def _bullets(data, soup):
    lines = data.get("bullets") or [item.get_text(" ", strip=True) for item in soup.select("li")]
    if not lines:
        lines = re.findall(r"(?:^|\n)\s*[-*•·]\s*([^\n]+)", soup.get_text("\n"))
    result = []
    sku = (data.get("sku") or "").split("-")[0]
    for line in lines:
        text = " ".join(BeautifulSoup(f"<div>{line}</div>", "html.parser").get_text(" ").split())
        text = re.sub(r"(?<=\d)\s+%", "%", text)
        if (text and not text.isupper() and not SKU_RE.search(text) and not INTERNAL_CODE.search(text)
                and not (sku and re.search(rf"\b{re.escape(sku)}\b", text, re.I))):
            result.append(text)
    return result


def availability_flags(variants):
    variants = variants or []
    if variants and all(v.get("available") in (False, 0, "0") for v in variants):
        return ["all_variants_unavailable"]
    return []


def _material(name, prose, family):
    # Preserve explicitly named components and exclude look-alike finishes.
    prose = re.sub(r"(?<=\d)\s+%", "%", prose)
    if family == "shoes":
        upper = re.search(rf"\b(?:{FIBRES}|suede)\s+upper\b", prose, re.I)
        return (upper.group(0).rsplit(" ", 1)[0], "upper") if upper else ("", "")
    composition = FABRIC_RE.search(prose)
    if composition:
        scope = re.match(r"\s+(shell|lining)\b", prose[composition.end():], re.I)
        return composition.group(0), scope.group(1).lower() if scope else ""
    shell = re.search(rf"\b(?:merino wool|{FIBRES})\s+shell\b", prose, re.I)
    if shell:
        return shell.group().rsplit(" ", 1)[0], "shell"
    material = re.search(rf"\b(?:{FIBRES})(?:[- /]+(?:{FIBRES}))*\b", name, re.I)
    if not material:
        material = re.search(rf"\b(?:made|crafted|cut)\s+from\s+(?:a\s+)?(?:{FIBRES})(?:[- /]+(?:{FIBRES}))*\b", prose, re.I)
        if material:
            return re.sub(r"^(?:made|crafted|cut)\s+from\s+(?:a\s+)?", "", material.group(), flags=re.I), ""
    return (material.group(), "") if material else ("", "")


def _material_clause(fabric, scope, plural=False):
    if not fabric:
        return ""
    if scope:
        return f"{'have' if plural else 'has'} a {fabric} {scope}"
    return f"{'are' if plural else 'is'} made from {fabric}"


def _category(family, name, product_type, garment, description):
    text = f"{product_type} {name}".lower()
    if re.search(r"\bwaistcoats?\b", text):
        return "Suits"
    if family in {"kids", "wedding", "sports_coats", "accessory", "shoes", "uncategorized"}:
        return V2_RULES[family]["category"]
    if re.search(r"\b(?:trousers?|pants)\b", text):
        return "Suit Trouser" if family == "formal" else "Business"
    if re.search(r"\bsuit jackets?\b", text):
        return "Suits Jackets"
    if re.search(r"\bovercoats?\b", text):
        return "Coats"
    if re.search(r"\bchinos?\b", text) and family == "business_casual":
        return "Chinos"
    if garment.lower() == "shirt" or re.search(r"\b(?:tees?|t-shirts?|polos?)\b", text):
        casual = re.search(r"\b(?:short[- ]sleeve[d]?|printed|casual|tee|t-shirt|polo)\b", text)
        printed = re.search(r"\b(?:printed|(?:tropical|floral) print)\b", description, re.I)
        linen = "linen" in text and not re.search(r"\bbusiness\b", text)
        return "Casual Shirts" if casual or printed or linen else "Business Shirts"
    return V2_RULES[family]["category"]


def _colour(data, name):
    supplied = (data.get("colour") or "").strip()
    if supplied.lower() in {"classic", "multi"}:
        return supplied, "", supplied
    base = {c.casefold() for c in (*V2_COLOURS, *COLOUR_MAP, supplied) if c}
    qualified = {f"{shade} {hue}" for shade in ("light", "dark", "deep", "pale") for hue in base if " " not in hue}
    choices = sorted(base | qualified, key=lambda item: (-len(item), item))
    inline = next((match.group() for item in choices
                   if (match := re.search(rf"\b{re.escape(item)}\b", name, re.I))), "")
    if supplied.casefold() in {"light", "dark"} and inline and not inline.lower().startswith(supplied.lower() + " "):
        return "", "", supplied
    value = inline or (supplied if supplied.lower() not in {"light", "dark"} else "")
    mapping = {key.casefold(): target for key, target in COLOUR_MAP.items()}
    return inline, mapping.get(value.casefold(), value.title()), supplied or inline


def generate_v2(data):
    name = data.get("name", "").strip()
    description = data.get("description", "") or ""
    product_type = data.get("product_type", "") or ""
    tags = data.get("tags", [])
    tags_text = ", ".join(tags) if isinstance(tags, list) else str(tags)
    family, why, ambiguous = detect_family(product_type, name, tags_text)
    rule = V2_RULES[family]
    inline_colour, colour, supplier_colour = _colour(data, name)
    soup = BeautifulSoup(f"<div>{description}</div>", "html.parser")
    clean_description = soup.get_text(" ", strip=True)
    fabric, scope = _material(name, clean_description, family)
    construction = ("single breasted", "double breasted")
    jacket_or_coat = re.search(r"\b(?:jackets?|blazers?|(?:over)?coats?)\b", f"{product_type} {name}", re.I)
    style = _extract(clean_description.replace("-", " "), construction) if jacket_or_coat else ""
    garment = _extract(f"{product_type} {name}", V2_GARMENT_WORDS)
    garment = GARMENT_MAPPINGS.get(garment.lower(), garment) if garment else ""
    detail_words = []
    garment_tokens = {token.lower() for token in _words(garment)}
    detail_source = name
    if inline_colour:
        detail_source = re.sub(rf"\b{re.escape(inline_colour)}\b", "", detail_source, flags=re.I)
    for sku in {data.get("sku") or "", (data.get("sku") or "").split("-")[0]} - {""}:
        if family == "shoes" and sku.isalpha():
            continue
        detail_source = re.sub(rf"(?<!\w){re.escape(sku)}(?!\w)", "", detail_source, flags=re.I)
    detail_source = SKU_RE.sub("", detail_source)
    core = " ".join(detail_source.split()).strip(" -")
    for term in STYLE_KEYWORDS:
        if term in construction and jacket_or_coat:
            continue
        if term.endswith("fit") or term in construction or term == "tailored":
            core = re.sub(rf"^{term.replace(' ', '[- ]')}\s+", "", core, flags=re.I)
    detail_source = core
    for word in re.findall(r"[^\W_]+(?:[-.'’][^\W_]+)*", detail_source):
        if word.lower() in {"classic", "multi"}:
            continue
        if word.lower() in garment_tokens or word.lower().rstrip("s") in {token.rstrip("s") for token in garment_tokens}:
            continue
        detail_words.append(word)
    detail = " ".join(detail_words).strip()
    title_parts = {"style": style, "detail": detail, "garment": garment or product_type}
    if (style and not (inline_colour and name.lower().endswith(" - " + inline_colour.lower()))
            and not re.search(r"\b" + style.lower().replace(" ", "[- ]") + r"\b", core, re.I)):
        core = f"{style} {core}".strip()
    base_title = f"{core} - {colour}" if colour and core else core
    sku_parts = (data.get("sku") or "").upper().split("-")
    collision_codes = VERIFIED_TITLE_CLASHES.get(base_title.casefold(), set())
    colour_code = re.sub(r"(?<=\d)[RSL]$", "", sku_parts[1]) if len(sku_parts) > 1 else ""
    clash_code = next((code for code in ("-".join(sku_parts[:2]), f"{sku_parts[0]}-{colour_code}", sku_parts[0])
                       if code in collision_codes), "")
    title_core = f"{core} ({clash_code})" if clash_code else core
    seo_title = f"{title_core} - {colour}" if colour and title_core else title_core
    allowed = list(rule["allowed_occasions"])
    blocked = [word for combo in rule["blocked_combos"] for word in combo if word not in allowed]
    flags = availability_flags(data.get("variants"))
    if (inline_colour and supplier_colour and inline_colour.casefold() != supplier_colour.casefold()
            and supplier_colour.casefold() not in {"light", "dark", "classic", "multi"}
            and not re.search(rf"\b{re.escape(supplier_colour)}\b", inline_colour, re.I)
            and not (inline_colour.title() in COLOUR_MAP and supplier_colour.title() in COLOUR_MAP
                     and COLOUR_MAP[inline_colour.title()] == COLOUR_MAP[supplier_colour.title()])):
        flags.append("supplier_colour_conflict")
    missing = []
    if ambiguous:
        if data.get("product_id") not in CATALOGUE_CATEGORY:
            flags.append("ambiguous family; manual review required")
    if not fabric:
        missing.append("fabric")
        flags.append("fabric missing")
    if not garment:
        missing.append("garment")
        flags.append("garment missing")
    pattern = _extract(clean_description, ("tropical print", "floral print", "plain grey pattern", "striped pattern", "check pattern"))
    if not pattern and re.search(r"\bstriped?\b", name, re.I) and re.search(r"\bstripe\b", clean_description, re.I):
        pattern = "stripe design"
    use = _extract(clean_description, ("warm-weather dressing", "business and occasion dressing", "spring and summer dressing", "summer dressing", "winter layering", "summer style", "casual and smarter settings", "everyday dressing", "cooler months", "smart-casual styling"))
    if "warm-weather dressing" in clean_description.lower():
        use = "warm-weather dressing"
    elif not use and re.search(r"\bwarm-weather (?:option|staple)\b", clean_description, re.I):
        use = "warm weather"
    pattern, use = pattern.lower(), use.lower()
    product_name = base_title.replace(" - ", " in ") or "This product"
    plural = bool(re.search(r"\b(?:shorts|trousers|pants|chinos|jeans|shoes|socks)\b", garment, re.I))
    summer_shorts = bool(fabric and not scope and not pattern and garment.lower() == "shorts"
                         and use in {"summer dressing", "warm-weather dressing"})
    if summer_shorts:
        use = "warm days"
    intro_bits = [product_name]
    if fabric:
        intro_bits.append(_material_clause(fabric, scope, plural))
    if pattern:
        intro_bits.append(f"{'with' if fabric else ('have' if plural else 'has')} a {pattern}")
    if use:
        intro_bits.append(f"{'for' if fabric or pattern else ('are designed for' if plural else 'is designed for')} {use}")
    intro = " ".join(intro_bits) + "."
    bullets = _bullets(data, soup)
    source_url = data.get("sourceUrl")
    boston_sparse = (isinstance(source_url, str)
                     and re.match(r"https://(?:www\.)?bostonclothing\.com\.au/products/", source_url, re.I)
                     and family in {"casual", "business_casual"} and len(bullets) <= 2)
    drawstring_fit = False
    if summer_shorts:
        details = f"{clean_description} {' '.join(bullets)}".lower()
        drawstring_fit = bool(re.search(r"\btapered (?:fit|silhouette)\b", details)
                and re.search(r"\belasticated waist(?:band)?\b", details)
                and re.search(r"\bdrawstring\b", f"{name.lower()} {details}"))
        if drawstring_fit:
            intro = (f"The {product_name} are cut from {fabric} with a tapered fit. "
                     f"An elasticated drawstring waist keeps the fit easy on {use}.")
        else:
            intro = f"Made from {fabric}, the {product_name} are designed for {use}."
    if boston_sparse and garment.lower() == "shorts":
        details = clean_description.lower()
        side_panels = re.search(r"\belasticated side panels\b", details)
        stretch = re.search(r"\b(?:stretch through the fabric|stretch fabric|fabric with stretch|stretch construction)\b", details)
        styling = re.search(r"\b(?:pair|wear|style|dress) (?:them|these shorts) (?:up )?with ([^.!?]+)", details)
        if side_panels and stretch:
            construction_copy = "Stretch fabric and elasticated side panels add comfort."
            intro = (f"{intro} {construction_copy}" if "%" in fabric else
                     f"The {product_name} combine stretch fabric with elasticated side panels for comfort.")
        elif side_panels:
            intro += " Elasticated side panels add comfort."
        elif stretch:
            intro += " The fabric has stretch for comfort."
        if styling:
            options = [label for term, label in (("polo", "a polo"), ("linen shirt", "a linen shirt"), ("tee", "a tee"))
                       if re.search(rf"\b{term}\b", styling.group(1))]
            if options:
                intro += " Pair them with " + " or ".join(options[:2]) + "."
        if (side_panels or stretch) and not bullets:
            bullets = [fabric] if fabric else []
            if side_panels:
                bullets.append("Elasticated side panels")
            elif stretch:
                bullets.append("Stretch fabric")
    shirt_features = []
    if boston_sparse and garment.lower() == "shirt":
        details = clean_description.lower()
        for cue, feature in (
            (r"\bfine grey stripe\b", "Fine grey stripe"),
            (r"\bbutton[- ]down collar\b", "Button-down collar"),
            (r"\beasy[- ]?care finish\b", "Easy-care finish"),
            (r"\b(?:stretch fabric|added stretch|fabric with stretch)\b", "Stretch fabric"),
            (r"\b(?:modern fit|more modern fit|more contemporary fit)\b", "Modern fit"),
        ):
            if re.search(cue, details):
                shirt_features.append(feature)
        if shirt_features:
            phrases = [("an " if feature.startswith("Easy") else "" if feature=="Stretch fabric" else "a ") + feature.lower()
                       for feature in shirt_features]
            construction = ", ".join(phrases[:-1]) + " and " + phrases[-1] if len(phrases) > 1 else phrases[0]
            intro = (f"{intro} It features {construction}." if fabric or pattern or use else
                     f"The {product_name} features {construction}.")
            if re.search(r"\bwith a tie for (?:the )?office\b", details) and re.search(r"\bopen[- ]neck with chinos\b", details):
                intro += " Wear it with a tie to the office, or open at the neck with chinos."
            elif re.search(r"\btailoring\b", details) and re.search(r"\bwith chinos\b", details):
                intro += " Wear it with tailoring, or pair it with chinos for a more relaxed look."
            bullets.extend(feature for feature in shirt_features if feature.lower() not in {bullet.lower() for bullet in bullets})
    # Recover objective construction facts from prose when Shopify omits list items.
    if not bullets:
        for cue, feature in (
            (r"\b(?:chest|tonal) pocket\b|\bpocket tee\b", "Chest pocket"),
            (r"\b(?:bound )?crew neck\b", "Crew neck"),
            (r"\bsoft cotton\b", "Soft cotton fabric"),
            (r"\bbutton[- ]down collar\b", "Button-down collar"),
            (r"\b(?:stretch fabric|stretch construction)\b", "Stretch fabric"),
        ):
            if re.search(cue, f"{name} {clean_description}", re.I):
                bullets.append(feature)
        if bullets and fabric:
            bullets.insert(0, fabric)
        if "Chest pocket" in bullets:
            intro += " A chest pocket adds a practical detail."
    paragraphs = [f"<p>{html.escape(intro)}</p>"]
    fit = _extract(clean_description, ("modern slim fit", "slim fit", "regular fit", "relaxed fit", "classic fit", "tailored fit")).lower()
    if not bullets:
        bullets = ([fit.capitalize()] if fit else [])
        if fabric:
            bullets.append(f"{fabric} {scope}".strip())
        if use:
            bullets.append(use.capitalize())
        for feature in ("cap toe design", "notch lapel", "elasticated side panels", "removable footbed", "tonal laces"):
            if re.search(rf"\b{feature}\b", clean_description, re.I):
                bullets.append(feature.capitalize())
    if bullets:
        paragraphs.append("<ul>" + "".join(f"<li>{html.escape(str(b))}</li>" for b in bullets) + "</ul>")
    seo_description = "\n".join(paragraphs)
    ending = f"{garment or product_type} {colour}".split()
    focus_words = re.findall(r"[\w-]+", re.sub(r"\b\d+(?:\.\d+)?\s*%", "", detail.lower()))
    if len(focus_words) + len(ending) > 6:
        focus_words = [word for word in focus_words if not re.fullmatch(FIBRES + r"|stretch", word)]
    ending = list(dict.fromkeys(word.lower() for word in ending))
    focus_words = [word for word in dict.fromkeys(focus_words)
                   if word not in set(ending) | {"with", "and", "in", "for", "the", "a", "of"}]
    if len(focus_words) + len(ending) < 3:
        focus_words += [word for word in re.findall(rf"\b(?:{FIBRES})\b", fabric.lower())
                        if word not in {part.lower() for part in focus_words + ending}][:1]
    focus = " ".join(focus_words[:max(0, 6 - len(ending))] + ending[:6]).lower()
    fibres = list(dict.fromkeys(re.findall(rf"\b(?:{FIBRES})\b", fabric.lower())))[:2]
    if set(fibres) == {"merino", "wool"}:
        fibres = ["merino wool"]
    features = ([pattern] if pattern else []) + [
        bullet.lower() for bullet in bullets
        if re.search(r"\b(?:fit|stretch|collar|waistband|pockets?|lapels?|vents?|placket|hemline|closure|lining|buttons?|cap toe|footbed|laces|side panels)\b", bullet, re.I)
        and not re.search(r"[%$]", bullet) and len(bullet.split()) <= 5
    ]
    if shirt_features:
        features = list(dict.fromkeys([*(feature.lower() for feature in shirt_features), *features]))
    features = features[:2]
    facts = " and ".join(fibres) or fabric.lower()
    material_clause = _material_clause(facts, scope, plural)
    clauses = [material_clause] if material_clause else []
    feature_prefix = "with " if material_clause else ("feature " if plural else "features ")
    if features:
        clauses.append(feature_prefix + " and ".join(features))
    if use:
        clauses.append(f"for {use}" if clauses else f"{'are' if plural else 'is'} designed for {use}")
    feature_index = int(bool(facts))
    if len(features) > 1 and len(" ".join([product_name, *clauses])) > 153:
        clauses[feature_index] = feature_prefix + features[0]
    if features and len(" ".join([product_name, *clauses])) > 153:
        clauses.pop(feature_index)
    tail = " ".join(clauses)
    lead = _truncate_words(product_name, 153 - len(tail))
    meta_description = (" ".join(filter(None, (lead, tail))) if lead else _truncate_words(product_name, 153)).rstrip(".")
    if not features and not use:
        meta_description = ""
        flags.append("thin_meta")
    elif meta_description:
        meta_description += "."
    if shirt_features and not facts:
        selected = [("an " if feature.startswith("Easy") else "" if feature=="Stretch fabric" else "a ") + feature.lower()
                    for feature in shirt_features[:2]]
        tail = " features " + " and ".join(selected)
        meta_description = _truncate_words(product_name, 153 - len(tail)) + tail + "."
    if drawstring_fit:
        fit_meta = f"{product_name} feature a tapered fit and an elasticated drawstring waist. Made from {fabric}."
        if len(fit_meta) <= 154:
            meta_description = fit_meta
    category = CATALOGUE_CATEGORY.get(data.get("product_id")) or _category(family, name, product_type, garment, clean_description)
    if data.get("product_id") in CATALOGUE_CATEGORY:
        why = f"{why}; approved catalogue category override"
    trace = {
        "family": {"matched": family, "why": why}, "rule": f"{family}_v2",
        "facts_used": [x for x in (fabric, style, garment, colour, pattern, use) if x],
        "facts_missing": missing, "occasion_words_allowed": allowed,
        "occasion_words_blocked": blocked, "title_parts": title_parts, "flags": flags,
        "category": category if category in WOO_CATEGORIES else "Uncategorized",
        "colour": colour,
        "supplier_colour": supplier_colour,
        "source_title_colour": inline_colour or supplier_colour,
        "base_title": base_title,
        "title_clash_style_code": clash_code,
    }
    all_occasions = {word for item in V2_RULES.values() for word in item["allowed_occasions"]}
    for word in all_occasions:
        if (word not in name.lower() and
                re.search(rf"\b{re.escape(word)}\b", f"{intro} {meta_description}", re.I)
                and word not in allowed):
            flags.append(f"unsupported occasion claim: {word}")
    trace["flags"] = flags
    return {"seo_title": seo_title, "seo_description": seo_description,
            "meta_title": _truncate_words(seo_title, 60), "meta_description": meta_description,
            "focus_keyphrase": focus, "profile": "v2", "seo_profile_version": "2",
            "trace": trace}
