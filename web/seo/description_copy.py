"""Build customer-facing copy from explicit supplier facts."""
import hashlib
import html
import re

from bs4 import BeautifulSoup

from .profile_v2 import FABRIC_RE, FIBRES, INTERNAL_CODE, SKU_RE


OCCASIONS = (
    (r"\b(?:kids|boys|girls|children)\b", "everyday wear"),
    (r"\bwaistcoats?\b", "formal and wedding layering"),
    (r"\b(?:jackets?|blazers?|sports coats?)\b", "business or smart-casual layering"),
    (r"\b(?:tees?|t-shirts?)\b", "everyday casual wear"),
    (r"\bshorts\b", "warm-weather casual wear"),
    (r"\bchinos?\b", "smart-casual wear"),
    (r"\b(?:casual|short[- ]sleeve)\b.*\bshirts?\b", "relaxed everyday wear"),
    (r"\b(?:business|office|formal|dress)\b.*\bshirts?\b", "office and formal wear"),
    (r"\bshirts?\b", "everyday and smart-casual wear"),
    (r"\b(?:suits?|tuxedos?|overcoats?)\b", "formal occasions"),
    (r"\b(?:trousers?|polos?)\b", "smart-casual wear"),
)
FEATURES = (
    (r"\b(?:set[- ]in sleeves?)\b", "Set-in sleeves"),
    (r"\bribbed (?:crew )?neckband and sleeves\b", "Ribbed neckband and sleeves"),
    (r"\bribbed (?:crew )?neckband\b", "Ribbed neckband"),
    (r"\bv[- ]neckline\b", "V-neckline"),
    (r"\b(?:fine )?(?:blue |grey )?microcheck\b", "Microcheck pattern"),
    (r"\b(?:fine )?(?:grey )?(?:pinstripe|stripe)\b", "Stripe pattern"),
    (r"\bblue check pattern\b", "Blue check pattern"),
    (r"\bplain grey pattern\b", "Plain grey design"),
    (r"\blightweight (?:construction|fabric|linen|comfort)\b", "Lightweight construction"),
    (r"\b(?:naturally breathable|breathable fabric|feels breathable|breathable linen)\b", "Breathable fabric"),
    (r"\bsoft finish\b", "Soft finish"),
    (r"\bsoft (?:cotton|lightweight fabric)\b|\bsoft,? lightweight fabric\b", "Soft fabric"),
    (r"\bdurable cotton blend\b", "Durable cotton blend"),
    (r"\bdurable construction\b", "Durable construction"),
    (r"\b(?:shape retention)\b", "Shape retention"),
    (r"\bWoolmark Certified\b", "Woolmark certified"),
    (r"\bbound crew neck(?:line)?\b", "Bound crew neck"),
    (r"\bcrew neck(?:line)?\b", "Crew neckline"),
    (r"\bchest pocket\b", "Chest pocket"),
    (r"\btonal pocket\b", "Tonal pocket"),
    (r"\bstraight hem(?:line)?\b", "Straight hemline"),
    (r"\bcutaway collar\b", "Cutaway collar"),
    (r"\bbutton[- ]down collar\b", "Button-down collar"),
    (r"\bclassic peak collar\b", "Classic peak collar"),
    (r"\bclassic collar\b", "Classic collar"),
    (r"\bstand[- ]up collar\b", "Stand-up collar"),
    (r"\bplain (?:two[- ]button )?rounded cuffs?\b", None),
    (r"\bplain buttoned cuffs?\b", "Plain buttoned cuffs"),
    (r"\bregular cuffs?\b", "Regular cuffs"),
    (r"\badjustable cuffs?\b", "Adjustable cuffs"),
    (r"\badjustable waist\b", "Adjustable waist"),
    (r"\bfrench placket\b", "French placket"),
    (r"\bbutton and zip closure\b", "Button and zip closure"),
    (r"\bzip security pockets\b", "Zip security pockets"),
    (r"\bcomfort joey pockets\b", "Joey pockets"),
    (r"\bjetted pockets\b", "Jetted pockets"),
    (r"\bflap pockets\b", "Flap pockets"),
    (r"\bchest ticket pocket\b", "Chest ticket pocket"),
    (r"\b(?:five|5)[- ]button (?:front|closure)\b", "Five-button closure"),
    (r"\bfour buttons on sleeves\b", "Four-button sleeves"),
    (r"\btwin vents at rear\b", "Twin rear vents"),
    (r"\bside.rear vents\b", "Side rear vents"),
    (r"\belasticated (?:drawstring waistband|waistband with drawstring)\b", "Elasticated drawstring waistband"),
    (r"\btwo[- ]button (?:rounded )?cuffs?\b", "Two-button cuffs"),
    (r"\brounded cuffs?\b", "Rounded cuffs"),
    (r"\belasticated (?:side panels|waistband|waist)\b", None),
    (r"\bdrawstring (?:waistband|waist)\b", "Drawstring waistband"),
    (r"\bbelt loops\b", "Belt loops"),
    (r"\bslanted (?:side seam|side) pockets\b", "Angled side pockets"),
    (r"\btwin rear welt pockets with button\b", "Buttoned twin rear welt pockets"),
    (r"\brear welt pockets with button\b", "Buttoned rear welt pockets"),
    (r"\b(?:twin )?rear welt pockets\b", None),
    (r"\bbutton fastening\b", "Button fastening"),
    (r"\badjustable back strap\b", "Adjustable back strap"),
    (r"\bnotch lapel[s]?\b", "Notch lapels"),
    (r"\bsingle[- ]breasted\b", "Single-breasted design"),
    (r"\bdouble[- ]breasted\b", "Double-breasted design"),
    (r"\bside vents\b", "Side vents"),
    (r"\bside pockets\b", "Side pockets"),
    (r"\bstrapped cuffs\b", "Strapped cuffs"),
    (r"\b(?:eight|six|four|two)[- ]button closure\b", None),
    (r"\b(?:marbled buttons|buttons with coordinating marbled finish)\b", "Marbled buttons"),
    (r"\b(?:removable footbed|tonal laces|cap toe design)\b", None),
    (r"\beasy[- ]?care (?:finish|fabric|cotton blend)\b", "Easy-care finish"),
    (r"\bwashed (?:olive )?finish\b", "Washed finish"),
    (r"\bfolded front placket\b", "Folded front placket"),
    (r"\bseamed front placket\b", "Seamed front placket"),
    (r"\bdarted back with shoulder yoke\b", "Darted back and shoulder yoke"),
    (r"\btail hemline\b", "Tail hemline"),
)
CARE = (
    r"machine wash(?: cold| warm| at \d+\s*°?c)?(?: with similar colours)?",
    r"hand wash(?: cold| warm)?",
    r"do not (?:bleach|tumble dry|iron|wash|dry clean)",
    r"line dry(?: in shade)?",
    r"(?:cool|warm|hot) iron",
    r"dry clean only",
    r"dry flat",
)
PART = r"shell|lining|contrast(?: fabric)?|filling|padding|outer(?: fabric)?|inner(?: fabric)?|trim|body|sleeves?"
PART_LABEL = re.compile(rf"^\s*({PART})\s*[:–-]?\s*$", re.I)
NEGATED_STRETCH = re.compile(r"\b(?:non[-\s]+stretch|(?:no|not|without)\s+(?:(?:any|added)\s+)?stretch)\b", re.I)
POSITIVE_STRETCH = re.compile(r"\b(?:stretch(?:y)?\s+(?:cotton|fabric|construction|material|blend|shirt|chinos?|shorts|waistcoat)|(?:cotton|comfort|added)\s+stretch|(?:fabric|material|construction)\s+(?:with|has|offers)\s+stretch|stretch through the fabric)\b", re.I)
EXCLUDED = re.compile(r"\b(?:shipping|delivery|returns?|refunds?|promotions?|discounts?|sale|payment|afterpay|klarna|zip pay|brand history|free shipping|buy now|\d+ shirts for)\b", re.I)



def composition_facts(lines, name, sections):
    # A component can appear before or after its fibre percentages, or as a heading.
    scoped = []
    unscoped = []
    part = None
    for line in lines:
        heading = PART_LABEL.fullmatch(line)
        if heading:
            part = heading.group(1)
            continue
        matches = list(FABRIC_RE.finditer(line))
        if not matches:
            labelled = re.fullmatch(rf"({PART})\s*[:–-]?\s+((?:{FIBRES})(?:[- ]blend)?)", line, re.I)
            if labelled:
                scoped.append(f"{labelled.group(1).capitalize()}: {labelled.group(2)}")
            elif part and re.fullmatch(rf"(?:{FIBRES})(?:[- ]blend)?", line, re.I):
                scoped.append(f"{part.capitalize()}: {line}")
        for match in matches:
            prefix = re.search(rf"\b({PART})\s*[:–-]?\s*$", line[:match.start()], re.I)
            suffix = re.match(rf"\s+({PART})\b", line[match.end():], re.I)
            label = prefix.group(1) if prefix else suffix.group(1) if suffix else part
            if label:
                scoped.append(f"{label.capitalize()}: {match.group()}")
            else:
                unscoped.append(match.group())
    # Unqualified percentages would misrepresent a garment with distinct components.
    if scoped:
        return scoped
    explicit = [line for line in sections.get("composition", []) if line in lines and
                re.fullmatch(rf"(?:natural fibres?|(?:{FIBRES}|suede)(?:[- ]blend)?)", line, re.I)]
    values = [*unscoped, *explicit]
    if not values:
        values = [line for line in lines if re.fullmatch(rf"(?:{FIBRES})(?:[- ]blend)?", line, re.I)]
    if not values:
        material = re.search(rf"\b(?:{FIBRES})(?:[- ]blend)?\b", name, re.I)
        if material:
            values = [material.group().capitalize()]
        else:
            material = re.search(rf"\b(?:made from|crafted from|cut from|woven from)\s+(?:a\s+)?((?:{FIBRES})(?:[- ]blend)?)\b", "\n".join(lines), re.I)
            if material:
                values = [material.group(1).capitalize()]
    if any(re.search(r"\bnatural fibres?\b", line, re.I) for line in lines) and not any("natural fibre" in value.lower() for value in values):
        values.append("Natural fibre")
    return values


def customer_title(title, sku):
    title = INTERNAL_CODE.sub("", SKU_RE.sub("", title))
    if sku:
        title = re.sub(rf"(?<![\w-]){re.escape(sku)}(?![\w-])", "", title, flags=re.I)
    title = re.sub(r"\(\s*(?:[A-Z]{2,}\d+[A-Z0-9-]*)?\s*\)", "", title)
    return " ".join(title.split()).replace(" - ", " in ")


def build_description(data, title, sections, family=""):
    source = BeautifulSoup(data.get("description", ""), "html.parser").get_text("\n", strip=True)
    bullets = [str(value) for value in data.get("bullets", [])]
    verified = [line for key in ("composition", "fit", "specifications", "care") for line in sections.get(key, [])]
    lines = [line.strip() for line in [*source.splitlines(), *bullets, *verified] if line.strip() and not EXCLUDED.search(line)]
    evidence = "\n".join(lines)
    identity = " ".join([data.get("name", ""), data.get("product_type", ""), *data.get("tags", [])])
    # Title and product type establish category; explicit text establishes technical facts.
    index = int.from_bytes(hashlib.sha256((data.get("sku") or title).encode()).digest()[:4], "big") % 4
    product = customer_title(title, data.get("sku", ""))
    # If a supplier happens to use one of our sentences, select another variant.
    def distinct_sentence(variants):
        supplier_sentences = {re.sub(r"[^\w\s]", "", sentence).strip().casefold()
                              for sentence in re.split(r"[.!?\n]", evidence)}
        for offset in range(len(variants)):
            candidate = variants[(index + offset) % len(variants)]
            if re.sub(r"[^\w\s]", "", candidate).strip().casefold() not in supplier_sentences:
                return candidate
        return variants[index]

    opening = distinct_sentence((f"Discover the {product}.", f"Meet the {product}.", f"Introducing the {product}.", f"Explore the {product}."))
    occasion = next((value for pattern, value in OCCASIONS if re.search(pattern, identity, re.I)), None)
    if occasion is None:
        occasion = {"casual": "everyday casual wear", "business_casual": "smart-casual wear",
                    "formal": "formal occasions", "wedding": "wedding and formal occasions",
                    "sports_coats": "smart-casual layering", "kids": "everyday wear"}.get(family, "styling with your wardrobe")
    closing = distinct_sentence((f"An option for {occasion}.", f"A versatile choice for {occasion}.", f"Consider this style for {occasion}.", f"An addition to your wardrobe for {occasion}."))
    blocks = ["<p>" + html.escape(opening) + "</p>"]

    def add(label, values):
        unique = list({value.casefold(): value for value in values}.values())
        if unique:
            blocks.append(f"<p><strong>{label}</strong></p><ul>" +
                          "".join(f"<li>{html.escape(value)}</li>" for value in unique) + "</ul>")

    add("Composition", composition_facts(lines, data.get("name", ""), sections))

    fit_evidence = evidence + "\n" + identity
    fits = [match.group().replace("-", " ").capitalize() for match in re.finditer(
        r"\b(?:modern slim|modern|slim|regular|relaxed|classic|tailored|tapered|straight|skinny)[- ](?:fit|leg)\b",
        fit_evidence, re.I)]
    # Preserve the more specific fit when the same source also says slim fit.
    if "Modern slim fit" in fits:
        fits = [fit for fit in fits if fit != "Slim fit"]
    add("Fit", fits)

    features = []
    feature_evidence = evidence + "\n" + identity
    for pattern, wording in FEATURES:
        match = re.search(pattern, feature_evidence, re.I)
        if match and not re.search(r"\b(?:no|without|not)\s+$", feature_evidence[max(0, match.start()-20):match.start()], re.I):
            feature = wording or match.group().capitalize()
            if feature == "Side pockets" and "Angled side pockets" in features:
                continue
            if feature == "Crew neckline" and "Bound crew neck" in features:
                continue
            features.append(feature)
    stretch_evidence = evidence + "\n" + data.get("name", "")
    has_stretch = bool(POSITIVE_STRETCH.search(stretch_evidence) and not NEGATED_STRETCH.search(stretch_evidence))
    if has_stretch:
        features.append("Stretch fabric")
    # Keep short technical entries from structured specifications; never copy prose.
    explicit_features = [*sections.get("specifications", []),
                         *(line for line in bullets if re.search(r"\b(?:collar|cuffs?|pockets?|waistband|hem(?:line)?|sleeves?|lapels?|vents?|placket|fastening|closure|buttons?|seams?|footbed|laces|sole)\b", line, re.I))]
    for line in explicit_features:
        if (line in lines and len(line.split()) <= 5 and not re.search(r"[.!?%]|\b(?:SKU|style code|lining|shell)\b", line, re.I)
                and not INTERNAL_CODE.search(line) and not SKU_RE.search(line) and not NEGATED_STRETCH.search(line)):
            if not any(re.search(pattern, line, re.I) for pattern, _ in FEATURES):
                features.append(line)
    features = list(dict.fromkeys(features))
    if "Buttoned twin rear welt pockets" in features:
        features = [value for value in features if value not in {"Twin rear welt pockets", "Rear welt pockets", "Buttoned rear welt pockets"}]
    elif "Buttoned rear welt pockets" in features:
        features = [value for value in features if value != "Rear welt pockets"]
    if "Twin rear vents" in features:
        features = [value for value in features if value != "Side rear vents"]
    if "Ribbed neckband and sleeves" in features:
        features = [value for value in features if value != "Ribbed neckband"]
    if "Elasticated drawstring waistband" in features:
        features = [value for value in features if value not in {"Elasticated waistband", "Drawstring waistband"}]
    if any("rounded cuff" in value.lower() and "two-button" in value.lower() for value in features):
        features = [value for value in features if value not in {"Two-button cuffs", "Rounded cuffs"}]
    if len(features) >= 2:
        add("Product features", features)
    elif features:
        blocks[0] = "<p>" + html.escape(opening.rstrip(".") + ", with " + features[0].lower() + ".") + "</p>"
    if re.search(r"\bshirts?\b", identity, re.I) and has_stretch:
        movement = "Stretch fabric allows ease of movement."
        if movement.casefold() in evidence.casefold():
            movement = "The stretch fabric offers flexibility."
        blocks.append("<p>" + movement + "</p>")
    care = [match.group().capitalize() for pattern in CARE for match in re.finditer(r"\b" + pattern + r"\b", evidence, re.I)]
    for line in sections.get("care", []):
        if line in lines and any(re.fullmatch(pattern, line, re.I) for pattern in CARE):
            care = [line if line.casefold() == value.casefold() else value for value in care]
    for line in sections.get("care", []):
        if line in lines and len(line.split()) <= 5 and re.match(r"^(?:wash|machine wash|hand wash|dry|do not|line dry|iron|cool iron|warm iron|hot iron|tumble dry|professional clean|gentle|reshape|remove)", line, re.I):
            if not any(value.casefold() == line.casefold() for value in care):
                care.append(line)
    add("Care instructions", care)
    blocks.append("<p>" + html.escape(closing) + "</p>")
    return "\n".join(blocks)
