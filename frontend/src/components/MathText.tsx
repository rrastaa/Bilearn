"use client";

import ReactMarkdown from "react-markdown";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";

interface MathTextProps {
  text: string;
  className?: string;
  inline?: boolean;
}

const BARE_LATEX_WITH_ARGS =
  /\\(?:frac|dfrac|tfrac|cfrac|sqrt|binom|dbinom|text|mathbf|mathrm|mathit|overline|underline|vec|hat|bar)(?:\[[^\]]*\])?(?:\{(?:[^{}]|\{[^{}]*\})*\})+/g;

const BARE_LATEX_SYMBOL =
  /\\(?:times|div|cdot|pm|mp|leq|le|geq|ge|neq|ne|approx|equiv|propto|infty|pi|theta|alpha|beta|gamma|delta|Delta|sigma|lambda|omega|Omega|triangle|angle|circ|perp|parallel|sin|cos|tan|cot|sec|csc|log|ln)\b/g;

function wrapBareLatex(segment: string): string {
  // First wrap commands with {arg} braces, skipping already-wrapped $...$
  let out = segment.replace(BARE_LATEX_WITH_ARGS, (m) => `$${m}$`);
  // Split again by $...$ before wrapping standalone symbol commands
  return out
    .split(/(\$[^$\n]+?\$)/g)
    .map((part, idx) =>
      idx % 2 === 1 ? part : part.replace(BARE_LATEX_SYMBOL, (m) => `$${m}$`)
    )
    .join("");
}

/**
 * Normalizes \(...\) and \[...\] to $...$ and $$...$$, and wraps bare LaTeX
 * commands (e.g. \frac{40}{161}) so remark-math renders them cleanly with KaTeX.
 */
function normalizeMathDelimiters(input: string): string {
  if (!input) return "";
  const withDelimiters = input
    .replace(/\\\[([\s\S]*?)\\\]/g, (_m, inner) => `$$${inner}$$`)
    .replace(/\\\(([\s\S]*?)\\\)/g, (_m, inner) => `$${inner}$`);

  return withDelimiters
    .split(/(\$\$[\s\S]*?\$\$|\$[^$\n]+?\$)/g)
    .map((part, idx) => (idx % 2 === 1 ? part : wrapBareLatex(part)))
    .join("");
}

export function MathText({ text, className = "", inline = false }: MathTextProps) {
  const normalized = normalizeMathDelimiters(text);

  return (
    <div className={`math-text leading-relaxed ${inline ? "inline" : ""} ${className}`}>
      <ReactMarkdown
        remarkPlugins={[remarkMath]}
        rehypePlugins={[rehypeKatex]}
        components={{
          p: ({ children }) =>
            inline ? <span>{children}</span> : <p className="mb-1.5 last:mb-0">{children}</p>,
          code: ({ children }) => (
            <code className="px-1.5 py-0.5 rounded bg-slate-200/80 dark:bg-slate-800 font-mono text-[0.9em]">
              {children}
            </code>
          ),
        }}
      >
        {normalized}
      </ReactMarkdown>
    </div>
  );
}
