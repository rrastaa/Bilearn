import ast
import re
import subprocess
import sys
import tempfile
import uuid
from pathlib import Path
from typing import Optional

from app.core.config import IMAGES_DIR


ALLOWED_IMPORTS = {
    "matplotlib",
    "matplotlib.pyplot",
    "matplotlib.patches",
    "matplotlib.ticker",
    "numpy",
    "math",
}

FORBIDDEN_NAMES = {
    "open",
    "exec",
    "eval",
    "compile",
    "__import__",
    "input",
    "globals",
    "locals",
    "vars",
    "getattr",
    "setattr",
    "delattr",
    "breakpoint",
}


def sanitize_svg(svg_code: str) -> Optional[str]:
    if not svg_code or "<svg" not in svg_code.lower():
        return None

    # Extract only the <svg ...>...</svg> block
    match = re.search(r"<svg[\s\S]*?</svg>", svg_code, flags=re.IGNORECASE)
    if not match:
        return None
    cleaned = match.group(0)

    # Remove dangerous tags completely
    for tag in ("script", "iframe", "object", "embed", "foreignObject", "link", "meta"):
        cleaned = re.sub(
            rf"<{tag}\b[^>]*>[\s\S]*?</{tag}>", "", cleaned, flags=re.IGNORECASE
        )
        cleaned = re.sub(rf"<{tag}\b[^>]*/>", "", cleaned, flags=re.IGNORECASE)

    # Remove inline event handlers (onClick, onload, onerror, etc.)
    cleaned = re.sub(
        r"""\s+on[a-zA-Z0-9_-]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)""",
        "",
        cleaned,
        flags=re.IGNORECASE,
    )

    # Remove javascript: and dangerous data: URLs in href / xlink:href / src
    cleaned = re.sub(
        r"""(href|xlink:href|src)\s*=\s*(["'])\s*(?:javascript:|vbscript:|data:text/html)[\s\S]*?\2""",
        r'\1=""',
        cleaned,
        flags=re.IGNORECASE,
    )

    cleaned = _clean_svg_latex_text(cleaned)
    return cleaned.strip()


_SUP_MAP = str.maketrans("0123456789+-=()n", "⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻⁼⁽⁾ⁿ")
_SUB_MAP = str.maketrans("0123456789+-=()", "₀₁₂₃₄₅₆₇₈₉₊₋₌₍₎")

_LATEX_SYMBOLS = [
    (r"\\times\b", "×"),
    (r"\\cdot\b", "·"),
    (r"\\div\b", "÷"),
    (r"\\pm\b", "±"),
    (r"\\leq\b|\\le\b", "≤"),
    (r"\\geq\b|\\ge\b", "≥"),
    (r"\\neq\b|\\ne\b", "≠"),
    (r"\\approx\b", "≈"),
    (r"\\infty\b", "∞"),
    (r"\\pi\b", "π"),
    (r"\\theta\b", "θ"),
    (r"\\alpha\b", "α"),
    (r"\\beta\b", "β"),
    (r"\\gamma\b", "γ"),
    (r"\\Delta\b", "Δ"),
    (r"\\delta\b", "δ"),
    (r"\\sigma\b", "σ"),
    (r"\\mu\b", "μ"),
    (r"\\lambda\b", "λ"),
    (r"\\omega\b", "ω"),
    (r"\\Omega\b", "Ω"),
    (r"\\rightarrow\b|\\to\b", "→"),
    (r"\\leftarrow\b", "←"),
    (r"\^\s*\\circ\b|\^\s*\{\\circ\}|\\degree\b", "°"),
]


def _latex_to_unicode(text: str) -> str:
    s = text.replace("$$", "").replace("$", "")
    s = s.replace("\\(", "").replace("\\)", "").replace("\\[", "").replace("\\]", "")

    def _frac_repl(m: re.Match) -> str:
        num, den = m.group(1).strip(), m.group(2).strip()
        if num == "1" and den == "2":
            return "½"
        if num == "1" and den == "3":
            return "⅓"
        if num == "1" and den == "4":
            return "¼"
        if num == "3" and den == "4":
            return "¾"
        return f"({num}/{den})"

    s = re.sub(r"\\(?:d?frac)\{([^{}]+)\}\{([^{}]+)\}", _frac_repl, s)
    s = re.sub(r"\\sqrt\{([^{}]+)\}", r"√(\1)", s)

    for pattern, sym in _LATEX_SYMBOLS:
        s = re.sub(pattern, sym, s)

    s = re.sub(r"\^\{([0-9+\-=()n]+)\}", lambda m: m.group(1).translate(_SUP_MAP), s)
    s = re.sub(r"\^([0-9n])", lambda m: m.group(1).translate(_SUP_MAP), s)
    s = re.sub(r"_\{([0-9+\-=()]+)\}", lambda m: m.group(1).translate(_SUB_MAP), s)
    s = re.sub(r"_([0-9])", lambda m: m.group(1).translate(_SUB_MAP), s)
    return s


def _clean_svg_latex_text(svg: str) -> str:
    def _repl(match: re.Match) -> str:
        open_tag, inner, close_tag = match.group(1), match.group(2), match.group(3)
        if "$" in inner or "\\" in inner or "^" in inner:
            inner = _latex_to_unicode(inner)
        return f"{open_tag}{inner}{close_tag}"

    return re.sub(
        r"(<(?:text|tspan)\b[^>]*>)([\s\S]*?)(</(?:text|tspan)>)",
        _repl,
        svg,
        flags=re.IGNORECASE,
    )


def _validate_matplotlib_ast(code: str) -> bool:
    try:
        tree = ast.parse(code)
    except SyntaxError:
        return False

    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            for alias in node.names:
                root = alias.name.split(".")[0]
                if alias.name not in ALLOWED_IMPORTS and root not in {"matplotlib", "numpy", "math"}:
                    return False
        elif isinstance(node, ast.ImportFrom):
            mod = node.module or ""
            root = mod.split(".")[0]
            if mod not in ALLOWED_IMPORTS and root not in {"matplotlib", "numpy", "math"}:
                return False
        elif isinstance(node, ast.Name):
            if node.id in FORBIDDEN_NAMES or node.id.startswith("__"):
                return False
        elif isinstance(node, ast.Attribute):
            if node.attr.startswith("__"):
                return False
    return True


def render_matplotlib_chart(python_code: str, timeout_sec: int = 12) -> Optional[str]:
    if not python_code or not python_code.strip():
        return None

    # Strip markdown fences if the model accidentally included them
    code = python_code.strip()
    if code.startswith("```"):
        code = re.sub(r"^```(?:python)?\s*", "", code)
        code = re.sub(r"\s*```$", "", code)

    # Strip plt.show() / plt.savefig() so our wrapper controls saving cleanly
    code = re.sub(r"plt\.show\s*\([^)]*\)", "", code)
    code = re.sub(r"plt\.savefig\s*\([^)]*\)", "", code)

    if not _validate_matplotlib_ast(code):
        return None

    with tempfile.NamedTemporaryFile("w", suffix=".py", delete=False, encoding="utf-8") as tmp:
        tmp_path = Path(tmp.name)
    with tempfile.NamedTemporaryFile("r", suffix=".svg", delete=False, encoding="utf-8") as svg_tmp:
        out_path = Path(svg_tmp.name)

    wrapper = f"""
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
import math

plt.rcParams.update({{
    "figure.facecolor": "#0f172a",
    "axes.facecolor": "#1e293b",
    "axes.edgecolor": "#475569",
    "axes.labelcolor": "#e2e8f0",
    "axes.titlecolor": "#f8fafc",
    "xtick.color": "#cbd5e1",
    "ytick.color": "#cbd5e1",
    "text.color": "#f1f5f9",
    "grid.color": "#334155",
    "grid.alpha": 0.5,
    "legend.facecolor": "#0f172a",
    "legend.edgecolor": "#334155",
    "font.size": 11,
    "svg.fonttype": "path",
}})

# --- User/AI generated plotting code ---
{code}
# --- End generated code ---

plt.tight_layout()
plt.savefig({str(out_path)!r}, format="svg", bbox_inches="tight", facecolor="#0f172a")
plt.close("all")
"""

    tmp_path.write_text(wrapper, encoding="utf-8")

    try:
        result = subprocess.run(
            [sys.executable, "-I", str(tmp_path)],
            capture_output=True,
            text=True,
            timeout=timeout_sec,
            check=False,
        )
        if result.returncode == 0 and out_path.exists() and out_path.stat().st_size > 0:
            raw_svg = out_path.read_text(encoding="utf-8", errors="ignore")
            cleaned = sanitize_svg(raw_svg)
            if not cleaned:
                return None
            # Strip fixed pt width/height on root <svg> when viewBox exists so it scales responsively
            if "viewBox=" in cleaned:
                cleaned = re.sub(
                    r'^(<svg\b[^>]*?)\s+(?:width|height)="[^"]*"',
                    r"\1",
                    cleaned,
                    count=2,
                )
                cleaned = re.sub(
                    r'^(<svg\b[^>]*?)\s+(?:width|height)="[^"]*"',
                    r"\1",
                    cleaned,
                    count=1,
                )
            return cleaned
        return None
    except Exception:
        return None
    finally:
        out_path.unlink(missing_ok=True)
        tmp_path.unlink(missing_ok=True)
