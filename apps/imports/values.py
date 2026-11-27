"""Conservative comparison-free import parsing; never modifies source evidence."""
import re
from decimal import Decimal
from rest_framework import serializers
from rest_framework.exceptions import ValidationError
from apps.staging.normalization.text import DIGITS

FINANCIAL = frozenset({"total_price", "deposit_amount", "monthly_rent", "budget", "deposit_budget", "monthly_rent_budget"})
PHONES = frozenset({"owner_phone", "visit_contact_phone", "mobile"})


class ValueIssue(ValueError):
    def __init__(self, code):
        self.code = code
        super().__init__(code)


def numeric_value(value, field, name):
    text = value.translate(DIGITS).strip()
    if name in FINANCIAL and re.search(r"تومان|ریال|ريال|میلیون|ميليون|میلیارد|ميليارد|هزار|million|billion|rial|toman", text, re.I):
        raise ValueIssue("ambiguous_monetary_unit")
    if len(text) > 80:
        raise ValueIssue("numeric_out_of_range")
    # Decimal dot or Arabic decimal separator, never a decimal comma.
    if "." in text and "٫" in text:
        raise ValueIssue("invalid_number")
    text = text.replace("٫", ".")
    sign = text[:1] if text[:1] in ("+", "-") else ""
    unsigned = text[len(sign):]
    parts = unsigned.split(".")
    if len(parts) > 2 or (len(parts) == 2 and not re.fullmatch(r"[0-9]+", parts[1])):
        raise ValueIssue("invalid_number")
    integer = parts[0]
    separators = {char for char in integer if not char.isascii() or not char.isdigit()}
    # All whitespace is one grouping convention; mixed comma/Arabic/space is rejected.
    separators = {" " if char.isspace() else char for char in separators}
    if separators:
        if len(separators) != 1 or not separators <= {",", "٬", " "}:
            raise ValueIssue("invalid_number")
        sep = next(iter(separators))
        integer = "".join(" " if char.isspace() else char for char in integer)
        if not re.fullmatch(r"[1-9][0-9]{0,2}(?:" + re.escape(sep) + r"[0-9]{3})+", integer):
            raise ValueIssue("invalid_number")
        integer = integer.replace(sep, "")
    if not re.fullmatch(r"[0-9]+", integer):
        raise ValueIssue("invalid_number")
    number = Decimal(sign + integer + ("." + parts[1] if len(parts) == 2 else ""))
    if isinstance(field, serializers.IntegerField):
        if number != number.to_integral_value():
            raise ValueIssue("invalid_number")
        return int(number)
    try:
        field.validate_precision(number)  # No quantization or rounding.
    except ValidationError:
        raise ValueIssue("numeric_out_of_range") from None
    return format(number, "f")


def boolean_value(value):
    key = value.translate(DIGITS).casefold()
    choices = {"true": True, "false": False, "yes": True, "no": False,
               "1": True, "0": False, "بله": True, "خیر": False, "بلی": True, "نه": False}
    if key not in choices:
        raise ValueIssue("invalid_boolean")
    return choices[key]


def phone_value(value, field):
    text = "".join(value.translate(DIGITS).split())
    if not re.fullmatch(r"\+?[0-9]+", text) or len(text) > field.max_length:
        raise ValueIssue("invalid_phone")
    return text  # Identifiers: preserve zeros and supplied country prefix, never infer one.
